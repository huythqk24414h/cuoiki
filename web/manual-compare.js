/* Compare saved manual snapshots without changing the current worksheet. */
(() => {
  'use strict';
  const q = id=>document.getElementById('manual-compare'+(id?'-'+id:''));
  const panel=q(''), left=q('a'), right=q('b'), side=q('side'), quantity=q('quantity');
  const result=q('rows'), status=q('status'), download=q('download'), plot=q('plot');
  const {simulateSweep}=window.LiquidityCalculator;
  const max=Number.MAX_SAFE_INTEGER;
  const fmt=(n,d=0)=>n==null?'—':n.toLocaleString('vi-VN',{maximumFractionDigits:d});
  const label=entry=>entry.payload.symbol+' · '+new Date(entry.savedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour12:false,fractionalSecondDigits:3,hour:'2-digit',minute:'2-digit',second:'2-digit',year:'numeric',month:'2-digit',day:'2-digit'})+' ICT';
  let entries=[], chart, packet;
  const sweptLevels=entry=>entry.payload[side.value==='buy'?'asks':'bids'];
  function limits(entry) {
    let total=0;
    return sweptLevels(entry).map(level=>total+=Number(level.quantity));
  }

  function draw(a,b,cutA,cutB,requested) {
    if(!window.echarts||!plot.clientWidth)return;
    const ends=[...cutA,...cutB];
    const end=Math.min(max,Math.max(2,Math.ceil(Math.max(...ends,requested)*1.15)));
    const points=new Set([1,requested,end]);
    for(const cutoff of ends){
      points.add(cutoff);
      if(cutoff<end)points.add(cutoff+1);
    }
    for(let i=1;i<40;i++)points.add(Math.max(1,Math.round(end*i/40)));
    const sizes=[...points].sort((x,y)=>x-y);
    const colors=['#2682bd','#c8102e'];
    const series=[a,b].flatMap((entry,i)=>{
      const scenarios=sizes.map(size=>simulateSweep(entry.payload,side.value,size));
      return [0,1].map(axis=>({
        name:i===0?'Sổ A':'Sổ B',type:'line',xAxisIndex:axis,yAxisIndex:axis,
        itemStyle:{color:colors[i]},showSymbol:false,connectNulls:false,
        data:scenarios.map(s=>[s.requested,axis===0?s.fillRatio*100:s.slippageBps]),
        ...(axis===1?{markLine:{silent:true,symbol:'none',label:{show:false},
          data:(i===0?cutA:cutB).map(xAxis=>({xAxis}))}}:{}),
      }));
    });
    const theme=getComputedStyle(document.documentElement);
    const ink=theme.getPropertyValue('--color-text').trim();
    chart??=window.echarts.init(plot);
    chart.setOption({animation:false,aria:{enabled:true},textStyle:{color:ink},legend:{top:0,data:['Sổ A','Sổ B'],textStyle:{color:ink}},
      grid:[{top:42,bottom:'57%',left:60,right:22},{top:'57%',bottom:53,left:60,right:22}],
      tooltip:{trigger:'axis',valueFormatter:value=>fmt(value,4)},
      xAxis:[0,1].map(i=>({type:'value',gridIndex:i,min:0,max:end,splitNumber:4,
        name:i===1?'Khối lượng yêu cầu (cp)':'',nameLocation:'middle',nameGap:32,
        axisLabel:{color:ink,hideOverlap:true,formatter:value=>fmt(value)}})),
      yAxis:['Tỷ lệ khớp (%)','Chi phí (bps)'].map((name,i)=>({type:'value',gridIndex:i,name,min:0,
        ...(i===0?{max:100}:{}),nameTextStyle:{color:ink,align:'left'},axisLabel:{color:ink}})),series},true);
    chart.resize();
  }

  function row(labelText, values) {
    const tr=document.createElement('tr'), label=document.createElement('th');
    label.scope='row';label.textContent=labelText;tr.append(label);
    for(const text of values){const td=document.createElement('td');td.textContent=text;tr.append(td);}
    return tr;
  }

  function render() {
    const a=entries.find(e=>e.id===left.value), b=entries.find(e=>e.id===right.value);
    const requested=Number(quantity.value);
    packet=null;
    download.disabled=true;
    result.replaceChildren();
    if(!a||!b||a.id===b.id||!Number.isSafeInteger(requested)||requested<=0){
      chart?.clear();
      plot.hidden=true;
      q('table').hidden=true;
      status.textContent=entries.length<2?'Tính và lưu hai sổ lệnh để bắt đầu so sánh.':
        a?.id===b?.id?'Chọn hai bản lưu khác nhau.':'Nhập khối lượng nguyên dương hợp lệ.';
      return;
    }
    const [x,y]=[a,b].map(e=>simulateSweep(e.payload,side.value,requested,{trace:true}));
    const cutA=limits(a),cutB=limits(b);
    const metric=(title,key,digits=0,scale=1)=>{
      const values=[x[key],y[key]];
      return row(title,[...values.map(v=>fmt(v==null?v:v*scale,digits)),
        values.some(v=>v==null)?'—':fmt((values[1]-values[0])*scale,digits)]);
    };
    result.append(metric('Khớp (cp)','filled'),metric('Thiếu (cp)','remaining'),
      metric('Tỷ lệ khớp (%)','fillRatio',2,100),metric('VWAP phần khớp (đ/cp)','vwap',4),
      metric('Chi phí toàn lệnh (bps)','slippageBps',4));
    q('table').hidden=false;
    status.textContent='Lượng lũy kế ở từng mức đối ứng: A '+cutA.map(n=>fmt(n)).join(' / ')+
      ' cp · B '+cutB.map(n=>fmt(n)).join(' / ')+' cp. Chênh lệch là B trừ A.';
    plot.hidden=false;
    if(panel.open)draw(a,b,cutA,cutB,requested);
    packet={schema_version:1,source:'manual',assumptions:'Static sweep, up to three displayed levels. Cost is null for partial fills.',
      calculator_script:document.querySelector('script[src^="/calculator-core.js"]')?.getAttribute('src'),
      web_release:document.querySelector('meta[name="app-release"]')?.content??null,
      order:{side:side.value,quantity:requested},
      cases:[a,b].map((entry,i)=>({payload:entry.payload,saved_at:entry.savedAt,metrics:entry.result,
        execution:[x,y][i]}))};
    download.disabled=false;
  }

  function sync() {
    entries=window.ManualBookHistory.entries();
    [left,right].forEach((select,i)=>{
      const previous=select.value;
      select.replaceChildren(...entries.map(entry=>{
        const option=document.createElement('option');option.value=entry.id;
        option.textContent=label(entry);return option;
      }));
      const fallback=i===0?entries[0]:entries.find(entry=>entry.id!==left.value);
      select.value=entries.some(entry=>entry.id===previous)?previous:fallback?.id||'';
      select.disabled=entries.length<2;
    });
    render();
  }
  [left,right,side,quantity].forEach(node=>node.addEventListener('input',render));
  panel.addEventListener('toggle',render);
  window.addEventListener('manual-history-change',sync);
  window.addEventListener('resize',()=>{if(panel.open)chart?.resize();});
  download.addEventListener('click',()=>{
    if(!packet)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='liquiditylab-so-sanh-so-lenh.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  sync();
})();
