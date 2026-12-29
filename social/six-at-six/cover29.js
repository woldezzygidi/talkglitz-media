const {chromium}=require('playwright');const fs=require('fs');
const b=(p,t)=>`data:${t};base64,`+fs.readFileSync(p).toString('base64');
const F='/home/claude/talkglitz-media/node_modules/@fontsource-variable/bricolage-grotesque/files/';
const u={latin:'U+0000-00FF,U+2000-206F,U+2122','latin-ext':'U+0100-02AF,U+20A0-20AB,U+20AD-20CF',vietnamese:'U+20AB'};
const ff=Object.keys(u).map(s=>`@font-face{font-family:B;src:url(${b(F+`bricolage-grotesque-${s}-standard-normal.woff2`,'font/woff2')});font-weight:200 800;font-stretch:75% 100%;unicode-range:${u[s]}}`).join('');
const P=n=>b(`cut/st_${n}.png`,'image/png');const logo=b('/home/claude/talkglitz-media/public/logo.webp','image/webp');
const W=b('cut/wiz.png','image/png');
const html=`<style>${ff}*{box-sizing:border-box;margin:0}body{width:1080px;height:1350px;background:#ff5a4a;font-family:B;color:#131313;overflow:hidden;position:relative}
.a{position:absolute}h1{font-stretch:76%;font-weight:800;letter-spacing:-.012em;font-variant-ligatures:none}</style>
<div class="a" style="left:60px;right:60px;top:48px;display:flex;align-items:center;gap:14px;font-size:30px;font-weight:700"><img src="${logo}" style="width:54px;height:54px;border-radius:50%">talkGlitz<span style="margin-left:auto">Tuesday, 29 December</span></div>
<img class="a" src="${W}" style="left:-235px;top:60px;height:1420px">
<svg class="a" style="inset:0" width="1080" height="1350">
<g transform="rotate(5 740 640)"><path d="M590 230 L890 230 L1010 350 L1010 1080 L470 1080 L470 350 Z" fill="#fff8e6"/><circle cx="740" cy="305" r="27" fill="#ff5a4a" stroke="#131313" stroke-width="7"/></g>
<path d="M785 306 C 760 190, 610 150, 470 300 " fill="none" stroke="#131313" stroke-width="7" stroke-linecap="round"/></svg>
<div class="a" style="left:470px;top:230px;width:540px;height:850px;transform:rotate(5deg);transform-origin:270px 410px;padding:140px 40px 0">
<h1 style="font-size:88px;line-height:.95">Would you sell Wizkid’s jacket for</h1>
<div style="font-stretch:75%;font-weight:800;font-size:228px;line-height:.95;margin-top:26px;white-space:nowrap">₦2m?</div>
<div style="border-top:6px dashed #131313;margin-top:26px;padding-top:24px;font-size:36px;line-height:1.22;font-weight:600">This fan reportedly said no. His friend filmed him asleep in it.</div></div>
<div class="a" style="left:0;right:0;bottom:0;height:190px;background:#131313;color:#fff;display:flex;align-items:center;padding:0 60px;gap:34px">
<div style="font-stretch:75%;font-weight:800;font-size:138px;line-height:1;white-space:nowrap;color:#ff5a4a">8 at 6</div>
<div style="font-size:34px;line-height:1.24;font-weight:600">Osimhen’s tears, Asake’s $261 tee and the Netflix No. 1 that came last</div>
<div style="font-size:30px;font-weight:700;background:#fff;color:#131313;padding:12px 20px">Swipe</div></div>`;
(async()=>{const c=await chromium.launch();const p=await c.newPage({viewport:{width:1080,height:1350}});await p.setContent(html);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);await p.screenshot({path:'d29/01.png'});await c.close()})();
