const test = require('node:test');
const assert = require('node:assert/strict');
const eligible = require('../js/victory');
const win = { result:'win', oppTitle:'GM', userTitle:null };
const search = { site:'chess', user:'Alice', options:{} };

test('an untitled Chess.com winner is verified just once per scan', async () => {
  const scan = {...search};
  let calls = 0;
  const request = async () => { calls++; return Response.json({username:'Alice'}); };
  for (let i=0;i<2;i++) assert.equal(await eligible(scan,win,{},request),true);
  assert.equal(calls,1);
});

test('preview, example, titled player, draw, loss and non-GM matches stay ordinary', async () => {
  for (const site of ['chess','lichess']) {
    const scan = {...search,site};
    const ok = async () => Response.json({username:'alice'});
    assert.equal(await eligible({...scan,example:true},win,{},ok),false);
    assert.equal(await eligible({...scan,options:{max:100}},win,{},ok),false);
    for (const change of [{userTitle:'CM'},{userTitle:'LM'},{result:'loss'},{result:'draw'},{oppTitle:'IM'},{oppTitle:'WGM'}]) {
      assert.equal(await eligible(scan,{...win,...change},{},ok),false);
    }
  }
});

test('honor title evidence and suppress unknown profiles', async () => {
  assert.equal(await eligible({...search,site:'lichess'},win,{}),true);
  assert.equal(await eligible({...search,site:'lichess'},{...win,userTitle:undefined},{}),false);
  assert.equal(await eligible({...search},win,{alice:'FM'},async()=>Response.json({username:'alice'})),false);
  for(const data of [{username:'alice',title:'NM'}, {}, {username:'other'}]) {
    assert.equal(await eligible({...search},win,{},async()=>Response.json(data)),false);
  }
  assert.equal(await eligible({...search},win,{},async()=>{throw Error('offline')}),false);
});
