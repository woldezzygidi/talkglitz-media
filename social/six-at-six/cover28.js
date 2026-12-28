const {chromium}=require('playwright');const fs=require('fs');
const b=(p,t)=>`data:${t};base64,`+fs.readFileSync(p).toString('base64');
const F='/home/claude/talkglitz-media/node_modules/@fontsource-variable/bricolage-grotesque/files/';
const u={latin:'U+0000-00FF,U+2000-206F,U+2122','latin-ext':'U+0100-02AF,U+20A0-20AB,U+20AD-20CF',vietnamese:'U+20AB'};
const ff=Object.keys(u).map(s=>`@font-face{font-family:B;src:url(${b(F+`bricolage-grotesque-${s}-standard-normal.woff2`,'font/woff2')});font-weight:200 800;font-stretch:75% 100%;unicode-range:${u[s]}}`).join('');
const P=n=>b(`cut/st_${n}.png`,'image/png');const logo=b('/home/claude/talkglitz-media/public/logo.webp','image/webp');
const rays=Array.from({length:18},(_,i)=>`<path d="M540 900 L${540+1700*Math.cos(i*Math.PI/9)} ${900+1700*Math.sin(i*Math.PI/9)} L${540+1700*Math.cos((i+.5)*Math.PI/9)} ${900+1700*Math.sin((i+.5)*Math.PI/9)}Z" fill="#ffd034"/>`).join('');
const html=`<style>${ff}*{box-sizing:border-box;margin:0}body{width:1080px;height:1350px;background:#fbbc04;font-family:B;color:#131313;overflow:hidden;position:relative}
.a{position:absolute}h1{font-stretch:76%;font-weight:800;letter-spacing:-.012em;font-variant-ligatures:none}
.tag{background:#131313;color:#fff;font-weight:700;font-size:28px;padding:7px 14px}</style>
<svg class="a" style="inset:0" width="1080" height="1350">${rays}</svg>
<div class="a" style="left:0;top:0;width:100%;height:20px;display:flex">${['#35c46b','#131313','#ff5a4a','#6ea8ff'].map(c=>`<i style="flex:1;background:${c}"></i>`).join('')}</div>
<div class="a" style="left:60px;right:60px;top:56px;display:flex;align-items:center;gap:14px;font-size:30px;font-weight:700"><img src="${logo}" style="width:54px;height:54px;border-radius:50%">TalkGlitz<span style="margin-left:auto">Monday, 28 December</span></div>
<h1 class="a" style="left:60px;top:132px;width:980px;font-size:112px;line-height:.93">“Some people thought<br>I’d fizzle out.”</h1>
<div class="a" style="left:50px;top:345px;font-stretch:75%;font-weight:800;font-size:292px;line-height:.9;letter-spacing:-.02em;color:#131313">₦<span style="margin-left:14px">1.23bn</span></div>
<img class="a" src="${P('wiz2')}" style="left:-250px;top:640px">
<img class="a" src="${P('funke')}" style="left:60px;top:530px">
<img class="a" src="${P('blaq')}" style="left:640px;top:735px">
<div class="a" style="left:0;right:0;bottom:0;height:206px;background:#131313;color:#fff;display:flex;align-items:center;padding:0 60px;gap:34px">
<div style="font-stretch:75%;font-weight:800;font-size:150px;line-height:1;white-space:nowrap;color:#fbbc04">8 at 6</div>
<div style="font-size:35px;line-height:1.24;font-weight:600">Funke’s record, a ₦12m club bill, and what Blaqbonez really said</div>
<div style="font-size:30px;font-weight:700;background:#fff;color:#131313;padding:12px 20px">Swipe</div></div>
<span class="a tag" style="left:44px;top:1080px">Wizkid</span><span class="a tag" style="right:44px;top:1080px">Blaqbonez</span><span class="a tag" style="left:400px;top:1080px">Funke Akindele</span>`;
(async()=>{const c=await chromium.launch();const p=await c.newPage({viewport:{width:1080,height:1350}});await p.setContent(html);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);await p.screenshot({path:'d28/cover_new.png'});await c.close()})();
