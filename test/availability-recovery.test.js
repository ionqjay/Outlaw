import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const script = readFileSync(new URL('../public/availability.js', import.meta.url), 'utf8');
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function setup(t) {
 const dom = new JSDOM('<p id="availabilityNotice">Checking</p><a data-view="quote" href="/quote">Quote</a><button id="startSubscriptionBtn">Subscribe</button><button id="manageBillingBtn" disabled>Billing</button><button id="submitRepairBtn">Submit</button>', {url:'https://example.test/pricing.html',runScripts:'outside-only'});
 t.after(() => dom.window.close());
 const w=dom.window, calls=[], timers=new Map(); let now=0,id=0;
 w.setTimeout=(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id;};
 w.clearTimeout=key=>timers.delete(key);
 w.fetch=(url,options)=>new Promise((resolve,reject)=>{calls.push({url,options,resolve,reject});options.signal.addEventListener('abort',()=>reject(new Error('aborted')));});
 w.eval(script);
 return {w,calls,timers,doc:w.document,
 async tick(ms){now+=ms;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn();}await flush();},
 async reply(index,mode='disabled'){calls[index].resolve({ok:true,json:async()=>({billingMode:mode,newQuotesAvailable:false})});await flush();}};
}
function locked(s){for(const el of s.doc.querySelectorAll('[data-view="quote"],#startSubscriptionBtn,#manageBillingBtn,#submitRepairBtn')){assert.equal(el.getAttribute('aria-disabled'),'true');if(el.tagName==='BUTTON')assert.equal(el.disabled,true);}}
test('19.5s cold response survives and disabled billing stays closed',async t=>{
 const s=setup(t);locked(s);await s.tick(19524);assert.equal(s.calls[0].options.signal.aborted,false);await s.reply(0);locked(s);assert.match(s.doc.getElementById('availabilityNotice').textContent,/not open yet/);assert.equal(s.timers.size,0);
});
test('bounded timeout offers accessible manual GET retry without duplicate flight',async t=>{
 const s=setup(t);await s.tick(30000);locked(s);const retry=s.doc.querySelector('#availabilityRetry');assert.ok(retry,'in-page retry');assert.equal(retry.tagName,'BUTTON');assert.equal(retry.type,'button');assert.match(retry.textContent,/retry/i);assert.equal(s.doc.getElementById('availabilityNotice').getAttribute('role'),'status');assert.equal(s.calls.length,1,'no auto retry');
 retry.focus();retry.click();retry.dispatchEvent(new s.w.Event('click'));retry.click();assert.equal(s.calls.length,2);assert.equal(retry.disabled,true);locked(s);assert.equal(s.calls[1].options.method,'GET');assert.equal(s.calls[1].options.cache,'no-store');assert.equal(s.calls[1].url,'/api/availability');
 s.calls[1].reject(new Error('offline'));await flush();assert.equal(retry.disabled,false);assert.equal(s.doc.activeElement,retry);retry.click();assert.equal(s.calls.length,3);await s.reply(2);locked(s);assert.match(s.doc.getElementById('availabilityNotice').textContent,/not open yet/);assert.equal(s.timers.size,0);
});
test('hung body bounded; late enabled response cannot unlock after timeout',async t=>{
 const s=setup(t);let body;s.calls[0].resolve({ok:true,json:()=>new Promise(resolve=>{body=resolve;})});await flush();await s.tick(30000);assert.equal(s.calls[0].options.signal.aborted,true);const retry=s.doc.querySelector('#availabilityRetry');assert.ok(retry);locked(s);retry.click();await s.reply(1);body({billingMode:'enabled'});await flush();locked(s);assert.match(s.doc.getElementById('availabilityNotice').textContent,/not open yet/);
});
test('enabled retry preserves originally disabled controls',async t=>{
 const s=setup(t);s.calls[0].reject(new Error('offline'));await flush();s.doc.querySelector('#availabilityRetry').click();await s.reply(1,'enabled');assert.equal(s.doc.getElementById('manageBillingBtn').disabled,true);assert.equal(s.doc.getElementById('startSubscriptionBtn').disabled,false);assert.equal(s.doc.getElementById('availabilityNotice'),null);
});
