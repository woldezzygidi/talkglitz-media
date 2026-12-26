const {chromium}=require('playwright');const fs=require('fs');
const M='/home/claude/talkglitz-media/public/news/media/';
const F='/home/claude/talkglitz-media/node_modules/@fontsource-variable/bricolage-grotesque/files/';
const b64=(p,t)=>`data:${t};base64,`+fs.readFileSync(p).toString('base64');
const img=f=>b64(f.startsWith('/')?f:M+f,'image/webp');
const ed=JSON.parse(fs.readFileSync(process.argv[2]));const out=process.argv[3];
const C={green:'#35c46b',yellow:'#fbbc04',red:'#ff5a4a',blue:'#6ea8ff'};
const logo=b64('/home/claude/talkglitz-media/public/logo.webp','image/webp');
const fx=['latin','latin-ext','vietnamese'].map(s=>fs.existsSync(F+`bricolage-grotesque-${s}-standard-normal.woff2`)?`@font-face{font-family:B;src:url(${b64(F+`bricolage-grotesque-${s}-standard-normal.woff2`,'font/woff2')});font-weight:200 800;font-stretch:75% 100%;unicode-range:${{latin:'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122','latin-ext':'U+0100-02AF,U+1E00-1E9F,U+20A0-20AB,U+20AD-20CF',vietnamese:'U+1EA0-1EF9,U+20AB'}[s]}}`:'').join('');
const css=`${fx}*{box-sizing:border-box;margin:0}body{width:1080px;height:1350px;font-family:B,'Inter';color:#131313;overflow:hidden}
.s{width:1080px;height:1350px;position:relative;padding:92px 72px 64px;display:flex;flex-direction:column}
.stripe{position:absolute;left:0;top:0;width:100%;height:20px;display:flex}.stripe i{flex:1}
.hd{display:flex;align-items:center;gap:16px;font-weight:700;font-size:30px;margin-bottom:34px}.hd img{width:56px;height:56px;border-radius:50%}.hd b{margin-left:auto;font-weight:700}
h1{font-stretch:78%;font-weight:800;line-height:.98;letter-spacing:-.015em;font-size:122px;text-wrap:balance}
p{font-size:41px;line-height:1.3;font-weight:500;text-wrap:pretty}mark{background:#131313;color:#fff;padding:0 .18em;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.ph{position:relative;overflow:hidden;background:#131313}.ph img{width:100%;height:100%;object-fit:cover;display:block}
.cap{position:absolute;left:0;bottom:0;background:#131313;color:#fff;font-size:24px;font-weight:600;padding:8px 14px}
.ft{margin-top:auto;display:flex;font-size:28px;font-weight:600;justify-content:space-between}
.num{font-stretch:75%;font-weight:800;letter-spacing:0;line-height:.82}`;
const stripe=k=>`<div class="stripe">${Object.values(C).map(c=>`<i style="background:${c}"></i>`).join('')}</div>`;
const hd=n=>`<div class="hd"><img src="${logo}">TalkGlitz<b>${n?`Story ${n} of 6`:ed.date}</b></div>`;
const ph=(p,st)=>`<div class="ph" style="${st}"><img src="${img(p.src)}" style="object-position:${p.pos||'50% 20%'}"><span class="cap">${p.cap}</span></div>`;
const L={
cover:s=>`<div class="s" style="background:#131313;color:#fff;padding-bottom:56px"><img src="${img(s.hero)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${s.pos}"><div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(19,19,19,.72) 0,rgba(19,19,19,0) 17%,rgba(19,19,19,0) 42%,rgba(19,19,19,.9) 74%,#131313 100%)"></div>${stripe()}<div style="position:relative;display:flex;flex-direction:column;flex:1">${hd()}
<div style="margin-top:auto;display:flex;align-items:flex-end;gap:26px"><span class="num" style="font-size:560px;color:${C.yellow};line-height:.74">6</span><span class="num" style="font-size:300px;line-height:.74">at 6</span></div>
<h1 style="font-size:92px;margin:58px 0 30px">${s.title}</h1>
<div style="display:flex;gap:14px;font-size:32px;font-weight:700;align-items:center">${s.names.map((x,i)=>`<span style="background:${Object.values(C)[i]};color:#131313;padding:8px 16px">${x}</span>`).join('')}<span style="margin-left:auto">Swipe</span></div></div></div>`,
full:(s,n)=>`</div>`,
feature:(s,n)=>`<h1>${s.title}</h1><div style="display:flex;gap:36px;margin-top:38px;flex:1;min-height:0">${ph(s.photo,'width:470px;flex:none')}<p>${s.text}</p></div><p style="margin:32px 0 34px">${s.more}</p>`,
number:(s,n)=>`<div class="num" style="font-size:${s.size||430}px">${s.num}</div><h1 style="font-size:104px;margin-top:40px">${s.title}</h1><div style="display:flex;gap:36px;margin-top:36px;flex:1;min-height:0"><div><p>${s.text}</p><p style="margin-top:26px">${s.more}</p></div>${ph(s.photo,'width:440px;flex:none')}</div><div style="height:34px"></div>`,
versus:(s,n)=>`<h1 style="font-size:106px">${s.title}</h1><div style="margin-top:36px;display:grid;gap:16px">${s.sides.map((x,i)=>`<div style="background:${i?'#131313':'#fff'};color:${i?'#fff':'#131313'};padding:28px 38px"><div style="font-size:32px;font-weight:600">${x.when}</div><div style="font-stretch:78%;font-weight:800;font-size:84px;line-height:1.02;margin-top:6px;text-wrap:balance">${x.say}</div></div>`).join('')}</div><p style="margin-top:38px">${s.text}</p><p style="margin-top:22px">${s.more}</p>`,
quote:(s,n)=>`<h1>${s.title}</h1><div style="display:flex;gap:36px;margin-top:40px;flex:1;min-height:0;margin-bottom:34px">${ph(s.photo,'width:470px;flex:none')}<div><p>${s.text}</p><p style="margin-top:26px">${s.more}</p></div></div>`,
photo:(s,n)=>`${ph(s.photo,`height:${s.h||560}px;flex:none`)}<h1 style="font-size:90px;margin-top:34px">${s.title}</h1><p style="margin-top:26px">${s.text}</p>`,
end:s=>`<div class="s" style="background:#131313;color:#fff">${stripe()}${hd()}<h1 style="font-size:124px;margin-top:10px">${s.title}</h1><div style="margin-top:46px">${s.list.map((t,i)=>`<div style="display:flex;gap:30px;align-items:center;padding:17px 0;border-top:2px solid #3a3a3a"><span class="num" style="font-size:84px;width:56px;color:${Object.values(C)[i%4]}">${i+1}</span><span style="font-size:42px;font-weight:600;line-height:1.15">${t}</span></div>`).join('')}</div><div class="ft"><span>Full stories on talkglitz.media</span><span>Link in bio</span></div></div>`};
(async()=>{const b=await chromium.launch();const pg=await b.newPage({viewport:{width:1080,height:1350}});let n=0,k=0;
for(const s of ed.slides){k++;let h=L[s.type](s,n);if(s.type==='full'){n++;const c=Object.values(C)[(n-1)%4];h=`<div class="s" style="background:${c};padding:0">${stripe()}<div style="height:740px;position:relative;margin-top:20px;overflow:hidden"><img src="${img(s.photo.src)}" style="width:100%;height:100%;object-fit:cover;object-position:${s.photo.pos}"><div style="position:absolute;inset:0 0 auto;padding:72px 72px 60px;color:#fff;background:linear-gradient(180deg,rgba(19,19,19,.75),rgba(19,19,19,0))">${hd(n)}</div><span class="cap">${s.photo.cap}</span></div><div style="padding:40px 72px 64px;flex:1;display:flex;flex-direction:column"><h1 style="font-size:116px">${s.title}</h1><p style="margin-top:26px">${s.text}</p><div class="ft"><span>${s.credit}</span><span>6 at 6</span></div></div></div>`}else if(!['cover','end'].includes(s.type)){n++;h=`<div class="s" style="background:${Object.values(C)[(n-1)%4]}">${stripe()}${hd(n)}${L[s.type](s,n)}<div class="ft"><span>${s.credit}</span><span>6 at 6</span></div></div>`}
await pg.setContent(`<style>${css}</style>${h}`);await pg.evaluate(()=>document.fonts.ready);await pg.waitForTimeout(200);
const o=await pg.evaluate(()=>{const s=document.querySelector('.s'),f=document.querySelector('.ft');if(!f)return [s.scrollHeight];return [s.scrollHeight,Math.round(f.getBoundingClientRect().bottom),f.previousElementSibling?Math.round(f.getBoundingClientRect().top-f.previousElementSibling.getBoundingClientRect().bottom):0]});
console.log(k,s.type,'height/footBottom/gap',o.join(' '));await pg.screenshot({path:`${out}/${String(k).padStart(2,'0')}.png`})}await b.close()})();
