/* Chrome runs Gemini Nano locally. Only a known explanation topic reaches the UI. */
(() => {
  'use strict';
  const button = document.querySelector('#manual-ai-run');
  const status = document.querySelector('#manual-ai-status');
  const output = document.querySelector('#manual-ai-output');
  const topics = ['depth','imbalance','spread'];
  const options = {expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]};
  const schema = {
    type:'object', properties:{topic:{type:'string',enum:topics}}, required:['topic'], additionalProperties:false,
  };
  const model = globalThis.LanguageModel;
  let available = false;
  let result, pending;

  function updateButton() { button.disabled = !available || !result || Boolean(pending); }
  (async () => {
    try { available = Boolean(model) && ['available','downloadable','downloading'].includes(await model.availability(options)); }
    catch { available = false; }
    status.textContent = available
      ? 'Gemini Nano trên thiết bị. Lần đầu Chrome có thể tải mô hình.'
      : 'Trình duyệt hoặc thiết bị chưa hỗ trợ Gemini Nano. Bạn vẫn có thể xem đầy đủ phần giải thích theo quy tắc.';
    updateButton();
  })();

  window.addEventListener('manual-result-change', event => {
    pending?.abort();
    result = event.detail;
    output.hidden = true;
    output.textContent = '';
    if (available) status.textContent = 'Gemini Nano trên thiết bị. Lần đầu Chrome có thể tải mô hình.';
    updateButton();
  });

  button.addEventListener('click', async () => {
    if (!available || !result || pending) return;
    const selected = result;
    const controller = new AbortController();
    const {signal} = controller;
    pending = controller;
    updateButton();
    status.textContent = 'Đang chuẩn bị mô hình trên thiết bị…';
    let session;
    try {
      session = await model.create({...options,signal,monitor(monitor) {
        monitor.addEventListener('downloadprogress', event => {
          if (!signal.aborted) status.textContent = 'Đang tải mô hình: '+Math.round(event.loaded*100)+'%.';
        });
      }});
      if (signal.aborted) return;
      status.textContent = 'Đang chọn chỉ báo để giải thích trước…';
      const facts = {
        bid_depth_vnd:selected.bid_depth_vnd, ask_depth_vnd:selected.ask_depth_vnd,
        imbalance:selected.imbalance, spread_bps:selected.spread_bps, levels:selected.levels,
      };
      const response = await session.prompt(
        'Choose the most informative topic to explain first in this hypothetical order book. Use depth for displayed liquidity, imbalance for marked bid/ask asymmetry, and spread for the best-price gap. Choose only a topic. Measurements: '+JSON.stringify(facts),
        {responseConstraint:schema,signal},
      );
      if (signal.aborted) return;
      const {topic} = JSON.parse(response);
      const index = topics.indexOf(topic);
      if (index === -1) throw new Error('Unsupported explanation topic');
      const labels = ['Độ sâu niêm yết','Mất cân bằng hai phía','Chênh lệch giá tốt nhất'];
      output.textContent = labels[index]+' · '+window.LiquidityCalculator.describeResult(selected)[index];
      output.hidden = false;
      status.textContent = 'Gemini Nano đã chọn chỉ báo. Diễn giải lấy từ kết quả do bộ tính xác định.';
    } catch {
      if (!signal.aborted) status.textContent = 'Chưa chạy được Gemini Nano. Phần giải thích theo quy tắc vẫn dùng được.';
    } finally {
      session?.destroy();
      if (pending === controller) pending = undefined;
      updateButton();
    }
  });
})();
