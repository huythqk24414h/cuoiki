/* Analysis uses the calculator's numbers. The device model picks a focus and a follow-up test. */
(() => {
  'use strict';
  const q = id => document.getElementById(id);
  const make = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
  const calculator = window.LiquidityCalculator;
  const model = globalThis.LanguageModel;
  const options = {expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]};
  const deadline = Date.parse('2026-12-13T00:00:00+07:00');
  const button = q('manual-ai-run'), status = q('manual-ai-status'), output = q('manual-ai-output');
  const codex = q('manual-codex-copy');
  let available = false, current, report, pending;

  const fmt = (n,d=0) => n.toLocaleString('vi-VN',{maximumFractionDigits:d});
  const number = (n,d=0) => calculator.formatDecimal(String(n),d);
  const money = n => number(n)+' đồng';
  const sideName = side => side==='buy'?'Mua':'Bán';

  function toggleActions() {
    button.disabled = !available || !report || Boolean(pending);
    codex.hidden = Date.now() >= deadline;
    codex.disabled = !report || codex.hidden;
  }

  (async () => {
    try { available = Boolean(model) && ['available','downloadable','downloading'].includes(await model.availability(options)); }
    catch { available = false; }
    status.textContent = available
      ? 'Gemini Nano đối chiếu các kịch bản ngay trên thiết bị. Chrome có thể tải mô hình ở lần đầu.'
      : 'Thiết bị chưa hỗ trợ Gemini Nano. Các kịch bản và số liệu đối chiếu vẫn có sẵn.';
    toggleActions();
  })();

  function buildReport({result,payload}, quantity, side) {
    const sizes = [...new Set([Math.ceil(quantity/2),quantity,quantity*2].filter(Number.isSafeInteger))];
    const scenarios = sizes.flatMap(size => ['buy','sell'].map(direction => ({
      side:direction,...calculator.simulateSweep(payload,direction,size),
    })));
    const selected = scenarios.find(row=>row.requested===quantity&&row.side===side);
    const opposite = scenarios.find(row=>row.requested===quantity&&row.side!==side);
    const first = Number((side==='buy'?payload.asks:payload.bids)[0].quantity);
    const scanned = side==='buy'?payload.asks:payload.bids;
    const capacity = scanned.reduce((sum,level)=>sum+Number(level.quantity),0);
    const halfSpread = Number(result.spread_bps)/2;
    const extra = selected.slippageBps==null?null:Math.max(0,selected.slippageBps-halfSpread);
    const purchase = sideName(side)+' '+fmt(quantity)+' cp';
    const findings = {
      spread: `Chênh lệch ở hai giá tốt nhất là ${number(result.spread_vnd_per_share,4)} đồng/cp (${number(result.spread_bps,4)} bps). Với lệnh khớp đủ, có thể dùng ${fmt(halfSpread,4)} bps làm mốc chi phí ở giá tốt nhất.`,
      depth: `Độ sâu mua ${money(result.bid_depth_vnd)}, bán ${money(result.ask_depth_vnd)}. Mất cân bằng ${number(result.imbalance,6)} phản ánh độ sâu theo giá trị. Để đối chiếu khả năng hấp thụ, so hai phía ở cùng ${fmt(quantity)} cp: ${sideName(side).toLowerCase()} khớp ${fmt(selected.fillRatio*100,2)}%, ${sideName(opposite.side).toLowerCase()} khớp ${fmt(opposite.fillRatio*100,2)}%.`,
      capacity: `${purchase}. Phía đối ứng có ${fmt(first)} cp ở giá tốt nhất và ${fmt(capacity)} cp trong ${scanned.length} mức đã nhập. ` +
        (selected.remaining ? `Còn thiếu ${fmt(selected.remaining)} cp; VWAP chỉ tính trên phần khớp. Hãy so với quy mô nhỏ hơn trong bảng.`
          : quantity>first ? `Khớp đủ; phần sử dụng mức sâu hơn làm tăng chi phí ${fmt(extra,4)} bps so với nửa spread.`
          : 'Khớp đủ tại giá tốt nhất trong ảnh chụp này.'),
    };
    const followups = {
      compare_sides:'So tỷ lệ khớp và chi phí của hai chiều với cùng khối lượng yêu cầu.',
      scale_order:'Đọc kết quả khi giảm hoặc tăng lượng yêu cầu, đặc biệt ở dòng bắt đầu thiếu lượng.',
      inspect_best:'Đối chiếu lượng tại giá tốt nhất với yêu cầu để xác định khi nào phải dùng mức sâu hơn.',
    };
    const facts = {side,quantity,first,capacity,spread_bps:result.spread_bps,imbalance:result.imbalance,
      bid_depth_vnd:result.bid_depth_vnd,ask_depth_vnd:result.ask_depth_vnd,scenarios};
    return {facts,findings,followups};
  }

  function renderReport() {
    pending?.abort();
    output.hidden = true;
    output.replaceChildren();
    q('manual-codex-status').textContent = '';
    const panel = q('manual-analysis');
    panel.hidden = !current;
    const version = document.querySelector('meta[name="app-release"]')?.content;
    q('manual-analysis-source').textContent = current
      ? `${current.payload.symbol} · Ảnh nhập tay ${new Date(current.payload.event_time).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})} ICT${version?' · Bản web '+version:''}`
      : '';
    const quantity = Number(q('sweep-quantity').value), side = q('sweep-side').value;
    report = current && Number.isSafeInteger(quantity) && quantity > 0 ? buildReport(current,quantity,side) : null;
    q('manual-analysis-table').hidden = !report;
    q('manual-analysis-lead').textContent = report ? report.findings.capacity : 'Nhập khối lượng nguyên dương ở phần Mô phỏng quét để xem các kịch bản.';
    if (report) {
      q('manual-analysis-rows').replaceChildren(...report.facts.scenarios.map(row => {
        const tr = document.createElement('tr');
        if(row.requested===quantity&&row.side===side) tr.className = 'manual-scenario-selected';
        tr.append(...[sideName(row.side),fmt(row.requested),fmt(row.filled),fmt(row.remaining),
          fmt(row.fillRatio*100,2)+'%', row.vwap==null?'—':fmt(row.vwap,2),
          row.slippageBps==null?'—':fmt(row.slippageBps,4)].map(value=>make('td',value)));
        return tr;
      }));
    }
    if (available) status.textContent = 'Bấm phân tích để Gemini Nano chọn hai điểm cần đọc và một phép đối chiếu tiếp theo.';
    toggleActions();
  }

  window.addEventListener('manual-result-change', event => {
    current = event.detail;
    renderReport();
  });
  q('manual-analysis-jump').addEventListener('click', () => {
    q('manual-analysis').scrollIntoView({block:'start'});
    q('manual-analysis-title').focus({preventScroll:true});
  });
  ['sweep-quantity','sweep-side'].forEach(id=>q(id).addEventListener('input',renderReport));

  codex.addEventListener('click', async () => {
    if (!report || Date.now()>=deadline) { toggleActions(); return; }
    const packet = 'Phản biện kết quả sổ lệnh nhập tay của LiquidityLab. Kiểm tra cách diễn giải độ sâu, chênh lệch giá và kết quả quét theo hai chiều. Chỉ dùng dữ liệu bên dưới. Các trường chi phí null nghĩa là thiếu lượng. Nêu mục nào cần kiểm tra thêm; tránh suy diễn giá tương lai hoặc đưa ra khuyến nghị đầu tư.\n\n'+JSON.stringify(report.facts,null,2);
    try {
      await navigator.clipboard.writeText(packet);
      q('manual-codex-status').textContent = 'Đã sao chép. Dán vào một chat Codex để yêu cầu phản biện.';
    } catch {
      const link = make('a','');
      const url = URL.createObjectURL(new Blob([packet],{type:'text/plain;charset=utf-8'}));
      link.href = url;
      link.download = 'liquiditylab-codex.txt';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      q('manual-codex-status').textContent = 'Đã tải hồ sơ để mở trong Codex.';
    }
  });

  button.addEventListener('click', async () => {
    if (!available || !report || pending) return;
    const selected = report;
    const controller = new AbortController();
    const {signal} = controller;
    const topics = Object.keys(selected.findings), checks = Object.keys(selected.followups);
    const schema = {type:'object',properties:{
      first:{type:'string',enum:topics}, second:{type:'string',enum:topics}, check:{type:'string',enum:checks},
    },required:['first','second','check'],additionalProperties:false};
    pending = controller;
    toggleActions();
    status.textContent = 'Đang mở Gemini Nano…';
    let session;
    try {
      session = await model.create({...options,signal,monitor(monitor) {
        monitor.addEventListener('downloadprogress', event => {
          if (!signal.aborted) status.textContent = 'Đang tải mô hình: '+Math.round(event.loaded*100)+'%.';
        });
      }});
      if (signal.aborted) return;
      status.textContent = 'Đang đối chiếu các kịch bản…';
      const response = await session.prompt(
        'Review hypothetical execution. Rank two different topics based on the supplied evidence: capacity (shortfalls or walking beyond best price), depth (asymmetry between sides and fills), spread (cost benchmark). Then choose a next comparison: compare_sides, scale_order, inspect_best. Use the requested side and size as anchor. Output codes only. '+JSON.stringify(selected.facts),
        {responseConstraint:schema,signal},
      );
      if (signal.aborted) return;
      const {first,second,check} = JSON.parse(response);
      if (first===second||!topics.includes(first)||!topics.includes(second)||!checks.includes(check)) throw Error('Invalid analysis plan');
      const items = make('ol','');
      items.append(make('li',selected.findings[first]),make('li',selected.findings[second]));
      output.replaceChildren(items,make('p','Đối chiếu tiếp: '+selected.followups[check]));
      output.hidden = false;
      status.textContent = 'Gemini Nano đã chọn hai điểm cần đọc từ các kịch bản đã tính.';
    } catch {
      if (!signal.aborted) status.textContent = 'Chưa chạy được Gemini Nano. Bạn có thể đọc các kịch bản bên trên.';
    } finally {
      session?.destroy();
      if (pending===controller) pending = undefined;
      toggleActions();
    }
  });
  toggleActions();
})();
