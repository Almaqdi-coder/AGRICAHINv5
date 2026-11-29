const {test}=require('node:test'),assert=require('node:assert/strict'),core=require('../js/packaging-plan-core.js');
test('Exact kg, litres and item quantities without rounding',()=>{
 assert.equal(core.amount('0.125',0),'125');assert.equal(core.amount('15',0),'15000');assert.equal(core.amount('0.5',1),'500');assert.equal(core.amount('3',2),'3');
 for(const value of ['0','-1','1e3','1.0001','15 kg','NaN','Infinity'])assert.throws(()=>core.amount(value,0));assert.throws(()=>core.amount('1.5',2));
});
test('Mixed package sizes total exactly; cap, precision and unit errors fail',()=>{
 const plan=core.normalize({version:1,unit:0,groups:[{kind:'Jar',size:'500',count:20},{kind:'Jar',size:'1000',count:5}]},'15000',0);
 assert.equal(core.expand(plan).length,25);assert.equal(core.expand(plan).reduce((n,p)=>n+BigInt(p.quantity),0n),15000n);
 assert.throws(()=>core.normalize(plan,'15001',0));assert.throws(()=>core.normalize(plan,'15000',1));assert.throws(()=>core.normalize({...plan,groups:[{kind:'Jar',size:'1',count:101}]},'101',0));assert.throws(()=>core.normalize({...plan,groups:[{kind:'Jar',size:'1',count:'1.5'}]},'1',0));assert.throws(()=>core.normalize({...plan,groups:[{kind:'<script>',size:'15000',count:1}]},'15000',0));
});
test('Seal format is deterministic, category-specific and unique per batch and package',()=>{
 const honey=core.seals({category:1,numericId:'42'},12);assert.equal(honey(2),'P012-HON-B0042-003');assert.notEqual(honey(0),honey(1));assert.notEqual(honey(0),core.seals({category:1,numericId:'43'},12)(0));assert.equal(core.seals({category:0,numericId:'1'},2)(0),'P002-COF-B0001-001');assert.equal(core.seals({category:2,numericId:'1'},2)(0),'P002-DAT-B0001-001');assert.throws(()=>core.seals({category:1,numericId:'1'},undefined));
});
test('Signature message binds producer, chain, registry, batch and quantities',()=>{
 const e={chainId:31337,registry:'0x'+'1'.repeat(40),producer:'0x'+'2'.repeat(40),batchId:'1',quantity:'1000',plan:{version:1,unit:0,groups:[{kind:'Jar',size:'500',count:2}]}};
 const message=core.message(e);for(const change of [{chainId:1},{registry:'0x'+'3'.repeat(40)},{producer:'0x'+'4'.repeat(40)},{batchId:'2'}])assert.notEqual(message,core.message({...e,...change}));assert.throws(()=>core.message({...e,quantity:'1200'}));
});
