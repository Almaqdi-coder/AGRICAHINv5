import * as d3 from 'd3';
import { escapeHtml, formatDateTime, shortHash } from './utils.js';

function buildMilestones({ batch, pkg, activeCert, latestCert, producer, certifier, packager }) {
  const milestones = [];

  milestones.push({
    id: 'harvest',
    stage: '01 · Harvest',
    shortLabel: 'Farm Harvest',
    dateLabel: batch.harvest,
    timestamp: batch.createdAt || `${batch.harvest}T08:00:00Z`,
    actor: producer?.name || shortHash(batch.farmerWallet),
    location: batch.location,
    detail: `${batch.variety} · ${batch.gi} · ${batch.details}`,
    status: 'done',
    temp: null,
    humidity: null
  });

  const reviewDone = batch.review?.status === 'Approved';
  const reviewWarn = batch.review?.status === 'Changes requested';
  milestones.push({
    id: 'review',
    stage: '02 · Inspection',
    shortLabel: 'Compliance',
    dateLabel: batch.review?.reviewedAt ? batch.review.reviewedAt.slice(0, 10) : 'Pending',
    timestamp: batch.review?.reviewedAt || '',
    actor: certifier?.name || shortHash(batch.certifierWallet),
    location: 'Quality & Origin Audit',
    detail: batch.review?.notes || `Status: ${batch.review?.status || 'Pending review'}`,
    status: reviewDone ? 'done' : reviewWarn ? 'error' : 'pending',
    temp: null,
    humidity: null
  });

  if (batch.assurance === 1) {
    milestones.push({
      id: 'packing',
      stage: '03 · Sealing',
      shortLabel: 'Packhouse Seal',
      dateLabel: batch.packing?.packedAt ? batch.packing.packedAt.slice(0, 10) : 'Pending',
      timestamp: batch.packing?.packedAt || '',
      actor: packager?.name || 'Hadramout Central Packhouse',
      location: 'Controlled Packhouse',
      detail: batch.packing?.packed
        ? (pkg ? `Seal ${pkg.seal} applied · ${batch.packing.packingNotes}` : batch.packing.packingNotes)
        : 'Awaiting packhouse receipt and serialized sealing.',
      status: batch.packing?.packed ? 'done' : 'pending',
      temp: null,
      humidity: null
    });
  }

  milestones.push({
    id: 'certificate',
    stage: batch.assurance === 1 ? '04 · Certified' : '03 · Certified',
    shortLabel: 'Certification',
    dateLabel: latestCert?.createdAt ? latestCert.createdAt.slice(0, 10) : 'Pending',
    timestamp: latestCert?.createdAt || '',
    actor: latestCert?.body || certifier?.name || 'Certifier',
    location: latestCert ? `Valid until ${latestCert.expiry}` : 'Digital Certificate',
    detail: latestCert
      ? `${latestCert.id} · ${latestCert.certType} (${activeCert ? 'Active' : latestCert.status})`
      : 'Awaiting digital certificate issuance.',
    status: activeCert ? 'done' : latestCert ? 'error' : 'pending',
    temp: null,
    humidity: null
  });

  if (batch.assurance === 0) {
    milestones.push({
      id: 'packing-std',
      stage: '04 · Sealing',
      shortLabel: 'Producer Seal',
      dateLabel: batch.packing?.packedAt ? batch.packing.packedAt.slice(0, 10) : 'Pending',
      timestamp: batch.packing?.packedAt || '',
      actor: producer?.name || 'Producer',
      location: batch.location,
      detail: batch.packing?.packed
        ? (pkg ? `Seal ${pkg.seal} applied · ${batch.packing.packingNotes}` : batch.packing.packingNotes)
        : 'Producer sealing unlocks after active certificate issuance.',
      status: batch.packing?.packed ? 'done' : 'pending',
      temp: null,
      humidity: null
    });
  }

  const checkpoints = pkg?.checkpoints || [];
  const transportPoints = checkpoints.filter((c) => c.action !== 'Received');
  const receivedPoint = checkpoints.find((c) => c.action === 'Received');

  if (transportPoints.length) {
    transportPoints.forEach((cp, idx) => {
      milestones.push({
        id: `cp-${idx}`,
        stage: `Transit · ${cp.action}`,
        shortLabel: cp.action === 'Collected' ? 'Pickup' : cp.action === 'Delivered' ? 'Delivered' : 'Transit Hub',
        dateLabel: cp.timestamp ? cp.timestamp.slice(0, 10) : '',
        timestamp: cp.timestamp || '',
        actor: 'Logistics Carrier',
        location: cp.location,
        detail: typeof cp.temperature === 'number'
          ? `Recorded ${cp.temperature.toFixed(1)}\u00b0C · ${cp.humidity}% RH at ${cp.location}`
          : cp.location,
        status: pkg?.onHold || pkg?.cancelled ? 'error' : 'done',
        temp: typeof cp.temperature === 'number' ? cp.temperature : null,
        humidity: typeof cp.humidity === 'number' ? cp.humidity : null
      });
    });
  } else {
    milestones.push({
      id: 'transit-pending',
      stage: '05 · Transit',
      shortLabel: 'In Transit',
      dateLabel: 'Pending',
      timestamp: '',
      actor: 'Assigned Transporter',
      location: 'Cold-Chain Logistics',
      detail: pkg ? 'Awaiting transporter collection and seal check.' : 'Select a package seal to inspect transport checkpoints.',
      status: pkg?.onHold || pkg?.cancelled ? 'error' : 'pending',
      temp: null,
      humidity: null
    });
  }

  milestones.push({
    id: 'retail',
    stage: 'Final · Retail',
    shortLabel: 'Retail Arrival',
    dateLabel: receivedPoint?.timestamp ? receivedPoint.timestamp.slice(0, 10) : 'Pending',
    timestamp: receivedPoint?.timestamp || '',
    actor: pkg?.outlet || 'Assigned Retailer',
    location: receivedPoint?.location || 'Retail Outlet',
    detail: receivedPoint
      ? `Confirmed receipt at ${receivedPoint.location} (Seal ${pkg.seal} verified)`
      : pkg?.onHold
        ? `Package placed on hold: ${pkg.issueNotes}`
        : pkg?.cancelled
          ? `Package cancelled: ${pkg.resolutionNotes}`
          : 'Awaiting retail receipt confirmation.',
    status: receivedPoint ? 'done' : pkg?.onHold || pkg?.cancelled ? 'error' : 'pending',
    temp: null,
    humidity: null
  });

  return milestones;
}

export function renderSupplyChainTimelineD3(host, ctx) {
  if (!host) return () => {};
  const milestones = buildMilestones(ctx);
  const hasTelemetry = milestones.some((m) => typeof m.temp === 'number');

  host.innerHTML = `
    <div class="d3-timeline-wrap">
      <div class="d3-svg-host"></div>
      <div class="d3-detail-bar" aria-live="polite"></div>
    </div>
  `;

  const svgHost = host.querySelector('.d3-svg-host');
  const detailBar = host.querySelector('.d3-detail-bar');
  let selectedIdx = milestones.reduce((acc, m, idx) => (m.status === 'done' ? idx : acc), 0);

  const updateDetail = (idx) => {
    selectedIdx = idx;
    const m = milestones[idx] || milestones[0];
    const badgeClass = m.status === 'done' ? 'is-valid' : m.status === 'error' ? 'is-error' : 'is-warn';
    const badgeText = m.status === 'done' ? '\u2713 Recorded' : m.status === 'error' ? '! Attention / Hold' : '• Pending';

    detailBar.innerHTML = `
      <div class="d3-detail-head">
        <div class="meta-line">
          <strong style="color:var(--text-primary)">${escapeHtml(m.stage)}</strong>
          <span aria-hidden="true">\u00b7</span>
          <span>${escapeHtml(m.actor)}</span>
          <span aria-hidden="true">\u00b7</span>
          <span>${escapeHtml(m.location)}</span>
        </div>
        <span class="status-label ${badgeClass}">${badgeText}</span>
      </div>
      <p class="d3-detail-copy">${escapeHtml(m.detail)}</p>
      <div class="d3-detail-meta">
        <span>Timestamp: <strong class="mono">${escapeHtml(m.timestamp ? formatDateTime(m.timestamp) : m.dateLabel)}</strong></span>
        ${typeof m.temp === 'number' ? `<span>Recorded Temp: <strong class="mono">${m.temp.toFixed(1)}\u00b0C</strong></span>` : ''}
        ${typeof m.humidity === 'number' ? `<span>Humidity: <strong class="mono">${m.humidity}%</strong></span>` : ''}
      </div>
    `;
  };

  const draw = () => {
    const width = Math.max(540, svgHost.clientWidth || 720);
    const height = hasTelemetry ? 278 : 176;
    const margin = { top: 44, right: 44, bottom: 26, left: 44 };
    const trackY = 74;

    d3.select(svgHost).selectAll('*').remove();

    const svg = d3
      .select(svgHost)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', '100%')
      .attr('height', height)
      .attr('role', 'img')
      .attr('aria-label', 'D3 supply chain journey timeline from farm harvest to retail arrival');

    const xScale = d3
      .scalePoint()
      .domain(milestones.map((_, i) => i))
      .range([margin.left, width - margin.right])
      .padding(0.15);

    // Base dashed timeline connector
    svg
      .append('line')
      .attr('x1', xScale(0))
      .attr('x2', xScale(milestones.length - 1))
      .attr('y1', trackY)
      .attr('y2', trackY)
      .attr('stroke', '#C8D3C5')
      .attr('stroke-width', 2.5)
      .attr('stroke-dasharray', '5,5');

    // Completed contiguous span
    let lastDoneIdx = -1;
    for (let i = 0; i < milestones.length; i++) {
      if (milestones[i].status === 'done') lastDoneIdx = i;
      else break;
    }
    if (lastDoneIdx > 0) {
      svg
        .append('line')
        .attr('x1', xScale(0))
        .attr('x2', xScale(lastDoneIdx))
        .attr('y1', trackY)
        .attr('y2', trackY)
        .attr('stroke', '#165B3D')
        .attr('stroke-width', 3.5)
        .attr('stroke-linecap', 'round');
    }

    // Telemetry sub-chart (Temperature °C across transit milestones)
    const tempPoints = milestones
      .map((m, idx) => ({ idx, m }))
      .filter((d) => typeof d.m.temp === 'number');

    if (hasTelemetry && tempPoints.length) {
      const chartTop = 148;
      const chartBottom = height - 34;
      const temps = tempPoints.map((d) => d.m.temp);
      const minT = Math.floor(Math.min(...temps) - 3);
      const maxT = Math.ceil(Math.max(...temps) + 3);

      const yScale = d3.scaleLinear().domain([minT, maxT]).range([chartBottom, chartTop]);

      // Subtle band background
      svg
        .append('rect')
        .attr('x', margin.left - 16)
        .attr('y', chartTop - 16)
        .attr('width', width - margin.left - margin.right + 32)
        .attr('height', chartBottom - chartTop + 28)
        .attr('rx', 8)
        .attr('fill', '#F4F7F2')
        .attr('stroke', '#E1E7DF');

      svg
        .append('text')
        .attr('x', margin.left - 4)
        .attr('y', chartTop - 2)
        .attr('fill', '#4B5E53')
        .attr('font-size', '11px')
        .attr('font-weight', '600')
        .text('Recorded Cold-Chain Temperature (\u00b0C)');

      const areaGen = d3
        .area()
        .x((d) => xScale(d.idx))
        .y0(chartBottom)
        .y1((d) => yScale(d.m.temp))
        .curve(d3.curveMonotoneX);

      const lineGen = d3
        .line()
        .x((d) => xScale(d.idx))
        .y((d) => yScale(d.m.temp))
        .curve(d3.curveMonotoneX);

      if (tempPoints.length > 1) {
        svg
          .append('path')
          .datum(tempPoints)
          .attr('d', areaGen)
          .attr('fill', 'rgba(22, 91, 61, 0.12)');

        svg
          .append('path')
          .datum(tempPoints)
          .attr('d', lineGen)
          .attr('fill', 'none')
          .attr('stroke', '#165B3D')
          .attr('stroke-width', 2.2);
      }

      // Dashed vertical guides linking timeline node -> temperature point
      svg
        .selectAll('.temp-guide')
        .data(tempPoints)
        .join('line')
        .attr('x1', (d) => xScale(d.idx))
        .attr('x2', (d) => xScale(d.idx))
        .attr('y1', trackY + 11)
        .attr('y2', (d) => yScale(d.m.temp))
        .attr('stroke', '#B8C6B6')
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '2,3');

      svg
        .selectAll('.temp-dot')
        .data(tempPoints)
        .join('circle')
        .attr('cx', (d) => xScale(d.idx))
        .attr('cy', (d) => yScale(d.m.temp))
        .attr('r', 4.5)
        .attr('fill', '#165B3D')
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', 1.5);

      svg
        .selectAll('.temp-label')
        .data(tempPoints)
        .join('text')
        .attr('x', (d) => xScale(d.idx))
        .attr('y', (d) => yScale(d.m.temp) - 10)
        .attr('text-anchor', 'middle')
        .attr('font-family', 'JetBrains Mono, monospace')
        .attr('font-size', '11px')
        .attr('font-weight', '600')
        .attr('fill', '#16241C')
        .text((d) => `${d.m.temp.toFixed(1)}\u00b0C`);
    }

    // Milestone Nodes
    const nodeGroups = svg
      .selectAll('.milestone-node')
      .data(milestones.map((m, i) => ({ m, i })))
      .join('g')
      .attr('class', 'milestone-node')
      .attr('transform', (d) => `translate(${xScale(d.i)}, ${trackY})`)
      .style('cursor', 'pointer')
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-label', (d) => `${d.m.shortLabel}: ${d.m.dateLabel}`);

    // Halo ring for active selection
    nodeGroups
      .append('circle')
      .attr('class', 'node-halo')
      .attr('r', 15)
      .attr('fill', 'none')
      .attr('stroke', (d) => (d.i === selectedIdx ? '#165B3D' : 'transparent'))
      .attr('stroke-width', 2)
      .attr('opacity', 0.35);

    nodeGroups
      .append('circle')
      .attr('r', 9.5)
      .attr('fill', (d) =>
        d.m.status === 'done'
          ? '#165B3D'
          : d.m.status === 'error'
            ? '#9F2F23'
            : '#FFFFFF'
      )
      .attr('stroke', (d) =>
        d.m.status === 'done'
          ? '#165B3D'
          : d.m.status === 'error'
            ? '#9F2F23'
            : '#8E5410'
      )
      .attr('stroke-width', 2.2);

    // Checkmark or dot inside node
    nodeGroups
      .append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '0.34em')
      .attr('font-size', '10px')
      .attr('font-weight', '700')
      .attr('fill', (d) => (d.m.status === 'pending' ? '#8E5410' : '#FFFFFF'))
      .text((d) => (d.m.status === 'done' ? '\u2713' : d.m.status === 'error' ? '!' : '\u2022'));

    // Top label (Stage name)
    nodeGroups
      .append('text')
      .attr('y', -22)
      .attr('text-anchor', 'middle')
      .attr('font-size', '11.5px')
      .attr('font-weight', '600')
      .attr('fill', '#16241C')
      .text((d) => d.m.shortLabel);

    // Bottom label (Date)
    nodeGroups
      .append('text')
      .attr('y', 26)
      .attr('text-anchor', 'middle')
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('font-size', '10.5px')
      .attr('fill', '#67786D')
      .text((d) => d.m.dateLabel);

    const selectNode = (idx) => {
      updateDetail(idx);
      svg
        .selectAll('.node-halo')
        .attr('stroke', (d) => (d.i === idx ? '#165B3D' : 'transparent'));
    };

    nodeGroups
      .on('click', (_, d) => selectNode(d.i))
      .on('mouseenter', (_, d) => selectNode(d.i))
      .on('keydown', (event, d) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectNode(d.i);
        }
      });
  };

  updateDetail(selectedIdx);
  draw();

  const ro = new ResizeObserver(() => draw());
  ro.observe(svgHost);

  return () => ro.disconnect();
}
