export const ASSETS = {
  heroHarvest: '/assets/images/hero_hadramout_harvest_1795880170948.jpg',
  sidrHoney: '/assets/images/produce_sidr_honey_1795880171597.jpg',
  mochaCoffee: '/assets/images/produce_mocha_coffee_1795880172096.jpg',
  hadramoutDates: '/assets/images/produce_hadramout_dates_1795880172150.jpg',
  packagingLab: '/assets/images/packaging_quality_lab_1795880173288.jpg',
  coldChainDispatch: '/assets/images/cold_chain_dispatch_1795880173841.jpg'
};

export const PRODUCE_PROFILES = [
  {
    id: 'Honey',
    title: 'Wadi Do\u2019an Sidr Honey',
    region: 'Wadi Do\u2019an, Hadramout',
    image: ASSETS.sidrHoney,
    alt: 'Traditional wooden beehives nestled beneath ancient Sidr trees in Wadi Doan, Hadramout',
    summary: 'Monofloral nectar harvested from seasonal Ziziphus spina-christi blooms using traditional log and box apiaries.',
    harvestWindow: 'October \u2013 December',
    standardUnit: 'Litres (L) or Kilograms (kg)',
    giZone: 'Wadi Do\u2019an Sidr GI',
    modelIndex: 1
  },
  {
    id: 'Coffee',
    title: 'Yemeni Highland Arabica',
    region: 'Haraz & Yafi\u2019a Terraces',
    image: ASSETS.mochaCoffee,
    alt: 'High-altitude stone agricultural terraces with ripe red Yemeni Arabica coffee cherries',
    summary: 'Heirloom Udaini and Dawairi cultivars grown on ancient stone terraces and sun-dried on raised clay beds.',
    harvestWindow: 'November \u2013 February',
    standardUnit: 'Kilograms (kg)',
    giZone: 'Yemen Heritage Terrace Zone',
    modelIndex: 0
  },
  {
    id: 'Dates',
    title: 'Seiyun Oasis Dates',
    region: 'Seiyun & Tarim, Hadramout',
    image: ASSETS.hadramoutDates,
    alt: 'Ripe golden-amber date clusters hanging beneath date palms in a Hadramout valley oasis',
    summary: 'Slow-ripened Khlas and Hamra dates nourished by traditional oasis irrigation channels across Wadi Hadramout.',
    harvestWindow: 'July \u2013 September',
    standardUnit: 'Kilograms (kg) or Cartons',
    giZone: 'Wadi Hadramout Oasis GI',
    modelIndex: 2
  }
];

export function produceImageForCategory(category) {
  const match = PRODUCE_PROFILES.find(
    (p) => p.id.toLowerCase() === String(category || '').toLowerCase()
  );
  return match ? match.image : ASSETS.heroHarvest;
}
