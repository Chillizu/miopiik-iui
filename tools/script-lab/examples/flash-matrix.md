```iui-js
<style>
*{box-sizing:border-box}
.wrap{display:grid;gap:10px;max-width:520px}
.card{border:1px solid var(--mi-border);border-radius:12px;padding:10px}
h4{margin:0 0 6px;font-size:15px}
.mat{display:inline-grid;grid-template-columns:repeat(2,auto);gap:4px;vertical-align:middle}
.mat span,.mat button{min-width:34px;padding:4px 6px;text-align:center;border-radius:6px;border:1px solid transparent;font-variant-numeric:tabular-nums;font:inherit;color:inherit}
.mat button{border-color:var(--mi-border);background:none;cursor:pointer}
.mat .hl{background:color-mix(in srgb,var(--mi-accent) 28%,transparent);border-color:var(--mi-accent)}
.row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
small,.hint{color:var(--mi-muted);font-size:12px}
.seg{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
.seg button{border:1px solid var(--mi-border);border-radius:999px;padding:3px 12px;background:none;color:inherit;font:inherit;cursor:pointer}
.seg button.on{background:var(--mi-accent);color:#fff;border-color:transparent}
label{font-size:13px}
select{font:inherit;padding:3px 6px;border:1px solid var(--mi-border);border-radius:6px;background:transparent;color:inherit}
#calc,#tres{margin-top:6px;font-size:13px}
.q{border-top:1px dashed var(--mi-border);padding-top:8px;margin-top:8px;font-size:13px}
.q:first-child{border:0;margin-top:6px;padding-top:0}
.fb{font-size:12px;margin-top:4px}
.ok{color:#1a9d5c}.no{color:#d14343}
</style>

<div class="wrap">
<div class="card">
<h4>① 行乘列：点结果中的格子</h4>
<div class="row" id="mm"></div>
<div id="calc"></div>
<small>高亮的行与列对应相乘再相加。</small>
</div>

<div class="card">
<h4>② 变换顺序：先做谁？</h4>
<small>整体矩阵 = 后做 × 先做</small>
<div class="row" style="margin-top:6px">
<label>先 <select id="s1"></select></label>
<label>后 <select id="s2"></select></label>
</div>
<div id="tres"></div>
</div>

<div class="card">
<h4>③ 易错点快判</h4>
<div id="quiz"></div>
</div>
</div>

<script>
(function(){
const $=s=>document.querySelector(s);

/* ① 行乘列 */
const A=[[1,2],[3,4]],B=[[5,6],[7,8]];
const grid=(M,btn)=>M.map((r,i)=>r.map((v,j)=>btn
  ?`<button data-i="${i}" data-j="${j}">${v}</button>`
  :`<span data-i="${i}" data-j="${j}">${v}</span>`).join('')).join('');
const C=A.map((r,i)=>r.map((_,j)=>A[i][0]*B[0][j]+A[i][1]*B[1][j]));
$('#mm').innerHTML=
  `<div class="mat">${grid(A)}</div><span>·</span>`+
  `<div class="mat">${grid(B)}</div><span>=</span>`+
  `<div class="mat">${grid(C,1)}</div>`;
const mA=$('#mm').children[0],mB=$('#mm').children[2],mC=$('#mm').children[4];
function pick(i,j){
  const c=A[i][0]*B[0][j]+A[i][1]*B[1][j];
  mA.querySelectorAll('span').forEach(e=>e.classList.toggle('hl',+e.dataset.i===i));
  mB.querySelectorAll('span').forEach(e=>e.classList.toggle('hl',+e.dataset.j===j));
  mC.querySelectorAll('button').forEach(e=>e.classList.toggle('hl',+e.dataset.i===i&&+e.dataset.j===j));
  $('#calc').innerHTML=`A 第${i+1}行 × B 第${j+1}列 = ${A[i][0]}×${B[0][j]} + ${A[i][1]}×${B[1][j]} = <b>${c}</b>`;
}
mC.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(b)pick(+b.dataset.i,+b.dataset.j);
});
pick(0,0);

/* ② 变换顺序 */
const T={
  R:{n:'旋转90°',M:[[0,-1],[1,0]]},
  F:{n:'关于x轴反射',M:[[1,0],[0,-1]]},
  S:{n:'剪切',M:[[1,1],[0,1]]}
};
['#s1','#s2'].forEach(s=>Object.keys(T).forEach(k=>$(s).add(new Option(T[k].n,k))));
$('#s2').selectedIndex=1;
const mul=(P,Q)=>P.map((r,i)=>r.map((_,j)=>r[0]*Q[0][j]+r[1]*Q[1][j]));
const fmt=M=>'<div class="mat">'+M.map(r=>r.map(v=>`<span>${v}</span>`).join('')).join('')+'</div>';
const pt=M=>`(${M[0][0]},${M[1][0]})`;
function upd(){
  const a=T[$('#s1').value],b=T[$('#s2').value];
  const M=mul(b.M,a.M),W=mul(a.M,b.M);
  const p1x=a.M[0][0],p1y=a.M[1][0];
  const p2x=b.M[0][0]*p1x+b.M[0][1]*p1y,p2y=b.M[1][0]*p1x+b.M[1][1]*p1y;
  $('#tres').innerHTML=
    `<div class="row" style="margin-top:6px">整体 = ${fmt(M)}</div>`+
    `<div style="margin-top:6px">(1,0)：先${a.n} → (${p1x},${p1y})，再${b.n} → (${p2x},${p2y})</div>`+
    `<div class="hint" style="margin-top:4px">写成“先${b.n}再做${a.n}”（${fmt(W)}）会把 (1,0) 送到 ${pt(W)}，顺序反了。</div>`;
}
$('#s1').addEventListener('change',upd);
$('#s2').addEventListener('change',upd);
upd();

/* ③ 易错点快判 */
const Q=[
  ['先做 A、后做 B，整体矩阵是 AB。',0,'后做的写在左边，应为 BA。'],
  ['AB = 0 可以推出 A = 0 或 B = 0。',0,'矩阵有零因子：[[1,0],[0,0]]·[[0,0],[0,1]] = 0，但两者都不是零矩阵。'],
  ['逆时针 90° 旋转矩阵是 [[0,−1],[1,0]]。',1,'(1,0) ↦ (0,1)，第一列就是 (0,1)。'],
  ['(AB)⁻¹ 就是 A⁻¹B⁻¹。',0,'顺序要反过来：(AB)⁻¹ = B⁻¹A⁻¹。']
];
$('#quiz').innerHTML=Q.map((q,k)=>
  `<div class="q">${k+1}. ${q[0]}<div class="seg">`+
  `<button data-k="${k}" data-a="1">对</button><button data-k="${k}" data-a="0">错</button></div>`+
  `<div class="fb" id="fb${k}"></div></div>`).join('');
$('#quiz').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const k=+b.dataset.k,ok=+b.dataset.a===Q[k][1],fb=$('#fb'+k);
  b.parentElement.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
  fb.className='fb '+(ok?'ok':'no');
  fb.textContent=(ok?'✓ 判断正确。':'✗ 判断有误。')+Q[k][2];
});
})();
</script>
```