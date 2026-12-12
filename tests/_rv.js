const { webkit, chromium } = require('playwright');
(async()=>{for (const bt of [webkit,chromium]){let b;try{b=await bt.launch()}catch(e){console.log('no',e.message.slice(0,80));continue}
for (const url of ['reviews.html','desserts.html','bread.html','news.html','contacts.html']){
const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:bt!==webkit?true:undefined,hasTouch:true});const p=await ctx.newPage();
await p.route(/fonts\.|cloudflare|google/,r=>r.abort());
await p.goto('http://localhost:8776/'+url);await p.waitForTimeout(400);
const H=await p.evaluate(()=>document.body.scrollHeight);
for(let y=0;y<H;y+=300){await p.mouse.wheel(0,300);await p.waitForTimeout(120)}
await p.waitForTimeout(1200);
const r=await p.evaluate(()=>[...document.querySelectorAll('.anim')].filter(e=>getComputedStyle(e).opacity<0.9).map(e=>e.className+' '+Math.round(e.getBoundingClientRect().top+scrollY)));
// scroll back up
await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(800);
const imgs=await p.evaluate(()=>[...document.querySelectorAll('.view.on img')].filter(i=>{const s=getComputedStyle(i);let e=i,o=1;while(e){o*=+getComputedStyle(e).opacity;e=e.parentElement}return o<0.5}).length);
console.log(bt.name(),url||'home','hidden rv:',r.length,r.slice(0,4),'invisible imgs:',imgs);await ctx.close()}
await b.close()}})();
