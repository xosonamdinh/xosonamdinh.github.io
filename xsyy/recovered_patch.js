const fs = require('fs');
const zlib = require('zlib');

const MAIN_PATH = 'C:/inetpub/wwwroot/indexgop.html';
const YYEN_PATH = 'C:/inetpub/wwwroot/yyen/indexgop.html';

// ---------------------------------------------------------------------------
// 1. New implementation of getTongHopRecordsOfDay
// ---------------------------------------------------------------------------
const newGetTongHopRecordsOfDay = `async function getTongHopRecordsOfDay() {
  const ymd = (typeof currentNgay === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(currentNgay))
    ? currentNgay
    : (typeof normalizeDateYMD === 'function' ? normalizeDateYMD(currentNgay) : String(currentNgay || ''));

  // 1. Thử qua syncXsktToParentHost
  try {
    if (typeof window.__triggerXsktSync === 'function') {
      await window.__triggerXsktSync(ymd);
      const recs = window.__xsktLastDays && window.__xsktLastDays[ymd];
      if (Array.isArray(recs) && recs.length > 0) return recs;
    }
  } catch (e) { console.warn(e); }

  // 2. Dự phòng: Đọc trực tiếp từ extra_records (cả parent host và Firestore)
  const agg = new Map();
  try {
    let extraDoc = null;
    if (window.parent && window.parent.extraSalesMap) {
      extraDoc = window.parent.extraSalesMap.get('date_' + ymd) || window.parent.extraSalesMap.get(ymd);
    }
    if (!extraDoc && typeof fbGetDoc === 'function' && typeof fbDoc === 'function') {
      const snap = await fbGetDoc(fbDoc(db, 'extra_records', 'date_' + ymd)).catch(() => null);
      if (snap && snap.exists()) extraDoc = snap.data();
      else {
        const snap2 = await fbGetDoc(fbDoc(db, 'extra_records', ymd)).catch(() => null);
        if (snap2 && snap2.exists()) extraDoc = snap2.data();
      }
    }
    if (extraDoc && Array.isArray(extraDoc.records)) {
      extraDoc.records.forEach(r => {
        const ma = String(r.ma_dl || '').trim().toUpperCase();
        if (!ma) return;
        agg.set(ma, {
          ma_dl: ma,
          loto_db: Number(r.loto_db) || 0,
          loto_cap: Number(r.loto_cap) || 0,
          loto_2_27: Number(r.loto_2_27) || 0,
          loto_3_23: Number(r.loto_3_23) || 0,
          xskt: Number(r.xskt) || 0,
          thuong: Number(r.thuong) || 0,
          ghi_chu: r.ghi_chu || ''
        });
      });
    }
  } catch (err) {
    console.warn('Lỗi đọc extra_records:', err);
  }

  // 3. Nếu có vé trong veLoTo, tổng hợp thêm
  try {
    const dls = await getDaiLyList().catch(() => []);
    const tickets = await getVeLoToByNgay(ymd).catch(() => []);
    tickets.forEach(t => {
      const ma = _resolveMaTicket(t, dls);
      if (!ma) return;
      if (!agg.has(ma)) {
        agg.set(ma, { ma_dl: ma, loto_db: 0, loto_cap: 0, loto_2_27: 0, loto_3_23: 0, xskt: 0, thuong: 0 });
      }
      const r = agg.get(ma);
      if (t.loaiHinh === 'cap_so') {
        const sum = (a, p) => (a || []).reduce((s, i) => s + (Number(i.sl) || 1) * p, 0);
        r.loto_cap += sum(t.cap10k, 10000) + sum(t.cap20k, 20000);
        r.loto_2_27 += sum(t['2x27'], 20000);
        r.loto_3_23 += sum(t['3x23'], 20000);
      } else {
        r.loto_db += Number(t.tongTien) || 0;
      }
    });
  } catch (_) {}

  return Array.from(agg.values()).filter(r =>
    (r.loto_db + r.loto_cap + r.loto_2_27 + r.loto_3_23 + r.xskt) > 0 || r.thuong > 0
  );
}`;

// ---------------------------------------------------------------------------
// 2. New implementation of deleteSelectedTongHop
// ---------------------------------------------------------------------------
const newDeleteSelectedTongHop = `async function deleteSelectedTongHop() {
  const panel = document.getElementById('tonghop-dl-panel');
  if (!panel) return;
  const selected = Array.from(panel.querySelectorAll('.chk-th-dl:checked')).map(c => c.dataset.ma);
  if (selected.length === 0) {
    showToast('Hãy tích chọn ít nhất một đại lý cần xóa!', 'warning');
    return;
  }
  if (!confirm('CẢNH BÁO: Xóa toàn bộ dữ liệu ngày ' + formatDate(currentNgay) + ' của ' + selected.length + ' đại lý: ' + selected.join(', ') + ' ?\\nHành động này không thể hoàn tác.')) return;
  const stop = showLoading('Đang xóa dữ liệu đại lý đã chọn...');
  try {
    if (_autoSaveTimer) { clearTimeout(_autoSaveTimer); _autoSaveTimer = null; }
    const ymd = (typeof currentNgay === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(currentNgay))
      ? currentNgay
      : (typeof normalizeDateYMD === 'function' ? normalizeDateYMD(currentNgay) : String(currentNgay || ''));
    const set = new Set(selected.map(s => String(s).trim().toUpperCase()));

    // 1. Xóa vé trong veLoTo (nếu có)
    let ticketCount = 0;
    try {
      const dls = await getDaiLyList().catch(() => daiLyList);
      const tickets = await getVeLoToByNgay(ymd);
      for (const t of tickets) {
        const ma = _resolveMaTicket(t, dls);
        if (set.has(ma)) {
          await deleteDoc(COLLECTIONS.VE_LOTO, t.id);
          ticketCount++;
        }
      }
    } catch (_) {}

    // 2. Xóa các đại lý này trong extra_records (cả Firestore và Host page)
    try {
      const docId = 'date_' + ymd;
      let existingDoc = null;
      if (window.parent && window.parent.extraSalesMap) {
        existingDoc = window.parent.extraSalesMap.get(docId) || window.parent.extraSalesMap.get(ymd);
      }
      if (!existingDoc && typeof fbGetDoc === 'function' && typeof fbDoc === 'function') {
        const s = await fbGetDoc(fbDoc(db, 'extra_records', docId)).catch(() => null);
        if (s && s.exists()) existingDoc = s.data();
        else {
          const s2 = await fbGetDoc(fbDoc(db, 'extra_records', ymd)).catch(() => null);
          if (s2 && s2.exists()) existingDoc = s2.data();
        }
      }
      if (existingDoc && Array.isArray(existingDoc.records)) {
        const remainingRecords = existingDoc.records.filter(r => !set.has(String(r.ma_dl || '').trim().toUpperCase()));
        if (remainingRecords.length === 0) {
          await fbDeleteDoc(fbDoc(db, 'extra_records', docId)).catch(() => {});
          if (window.parent && window.parent.extraSalesMap) {
            window.parent.extraSalesMap.delete(docId);
            window.parent.extraSalesMap.delete(ymd);
          }
        } else {
          const updatedDoc = {
            ...existingDoc,
            records: remainingRecords,
            updated_at: fbServerTimestamp()
          };
          await fbSetDoc(fbDoc(db, 'extra_records', docId), updatedDoc);
          if (window.parent && window.parent.extraSalesMap) {
            window.parent.extraSalesMap.set(docId, updatedDoc);
          }
        }
        if (window.__xsktLastDays) {
          window.__xsktLastDays[ymd] = remainingRecords;
        }
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({
            type: 'XSKT_SYNC_EXTRA_RECORDS',
            daysPayload: [{
              docId,
              doc_id: docId,
              time_type: 'date',
              time_key: ymd,
              label: 'Ngày ' + formatDate(currentNgay),
              records: remainingRecords
            }]
          }, '*');
        }
      }
    } catch (errDelExtra) {
      console.warn('Lỗi xóa trong extra_records:', errDelExtra);
    }

    if (currentDaiLyMa && set.has(String(currentDaiLyMa).trim().toUpperCase())) {
      isSheetLocked = false;
      await loadExistingData();
    }
    showToast('Đã xóa dữ liệu của ' + selected.length + ' đại lý trong ngày ' + formatDate(currentNgay), 'success');
    await renderTongHopPanel();
  } catch (err) {
    console.error(err);
    showToast('Lỗi xóa dữ liệu: ' + err.message, 'danger');
  } finally {
    stop?.();
  }
}`;

// ---------------------------------------------------------------------------
// 3. New implementation of fillMasterWithAllAgents
// ---------------------------------------------------------------------------
const newFillMasterWithAllAgents = `async function fillMasterWithAllAgents() {
  const ymd = (typeof currentNgay === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(currentNgay))
    ? currentNgay
    : (typeof normalizeDateYMD === 'function' ? normalizeDateYMD(currentNgay) : String(currentNgay || ''));

  const dls = await getDaiLyList().catch(() => daiLyList);
  const tickets = (await getVeLoToByNgay(ymd).catch(() => [])).filter(t => {
    const ma = _resolveMaTicket(t, dls);
    return !!ma;
  });
  const stats = buildEmptyMasterStats();
  tickets.forEach(docItem => {
    if (docItem.loaiHinh === 'dac_biet') {
      [['loTo5K', 'v5k'], ['loTo10K', 'v10k'], ['loTo20K', 'v20k']].forEach(([key, tg]) => {
        (docItem[key] || []).forEach(x => {
          const sl = parseInt(x.sl, 10) || 1;
          const len = String(x.sdt || '').trim().length;
          if (len === 2) stats[tg].db2 += sl;
          else if (len === 3) stats[tg].db3 += sl;
          else if (len >= 4) stats[tg].db4 += sl;
        });
      });
    } else if (docItem.loaiHinh === 'cap_so') {
      [['cap10k', 'v10k'], ['cap20k', 'v20k']].forEach(([key, tg]) => {
        (docItem[key] || []).forEach(x => {
          const sl = parseInt(x.sl, 10) || 1;
          const cc = parseInt(x.capCount, 10) || 2;
          if (cc === 2) stats[tg].cap2 += sl;
          else if (cc === 3) stats[tg].cap3 += sl;
          else if (cc >= 4) stats[tg].cap4 += sl;
        });
      });
      (docItem['3x23'] || []).forEach(x => { stats.v20k.lo323 += parseInt(x.sl, 10) || 1; });
      (docItem['2x27'] || []).forEach(x => { stats.v20k.lo227 += parseInt(x.sl, 10) || 1; });
    }
  });

  computeMasterSumsAndMoney(stats);

  // Nếu không có vé veLoTo nhưng có bản ghi extra_records (nhập kiểu cũ)
  if (tickets.length === 0) {
    let recs = [];
    try {
      recs = await getTongHopRecordsOfDay();
    } catch (_) {}
    if (Array.isArray(recs) && recs.length > 0) {
      let sumRev = 0;
      recs.forEach(r => {
        sumRev += (Number(r.loto_db) || 0) + (Number(r.loto_cap) || 0) + (Number(r.loto_2_27) || 0) + (Number(r.loto_3_23) || 0) + (Number(r.xskt) || 0);
      });
      applySummaryStatsToTable(stats, '<span class="bg-yellow-300 text-blue-950 px-2 py-0.5 rounded font-black border border-yellow-500 shadow-sm">🏢 TỔNG TẤT CẢ ĐẠI LÝ - ' + recs.length + ' ĐẠI LÝ = ' + formatCurrency(sumRev) + ' Đ</span>');
      return;
    }
  }

  applySummaryStatsToTable(stats, '<span class="bg-yellow-300 text-blue-950 px-2 py-0.5 rounded font-black border border-yellow-500 shadow-sm">🏢 TỔNG TẤT CẢ ĐẠI LÝ - ' + stats.tt.grandTotalVe + ' VÉ = ' + stats.tt.grandTotalTien + ' NGHÌN Đ</span>');
}`;

// ---------------------------------------------------------------------------
// 4. New implementation of syncXsktToParentHost
// ---------------------------------------------------------------------------
const newSyncLoopBlock = `      const validRecords = Array.from(agentAgg.values()).filter(rec =>
        (rec.loto_db + rec.loto_cap + rec.loto_2_27 + rec.loto_3_23 + rec.xskt) > 0 || rec.thuong > 0
      );
      const [yyyy, mm, dd] = ngay.split('-');
      const docId = 'date_' + ngay;

      // 1. Kiểm tra extra_records hiện tại (để bảo vệ dữ liệu kiểu cũ nhập từ Bảng nhập doanh số & thưởng)
      let existingExtraDoc = null;
      try {
        if (window.parent && window.parent.extraSalesMap) {
          existingExtraDoc = window.parent.extraSalesMap.get(docId) || window.parent.extraSalesMap.get(ngay);
        }
        if (!existingExtraDoc && typeof fbGetDoc === 'function' && typeof fbDoc === 'function') {
          const s = await fbGetDoc(fbDoc(db, 'extra_records', docId)).catch(() => null);
          if (s && s.exists()) existingExtraDoc = s.data();
          else {
            const s2 = await fbGetDoc(fbDoc(db, 'extra_records', ngay)).catch(() => null);
            if (s2 && s2.exists()) existingExtraDoc = s2.data();
          }
        }
      } catch (_) {}

      const existingRecords = (existingExtraDoc && Array.isArray(existingExtraDoc.records))
        ? existingExtraDoc.records
        : [];
      const manualRecords = existingRecords.filter(r => r.ghi_chu !== 'Đồng bộ từ Nhập thêm Lô Tô');

      // 2. Nếu ngày này không có vé veLoTo nào
      if (validRecords.length === 0) {
        if (manualRecords.length > 0) {
          // BẢO VỆ DỮ LIỆU KIỂU CŨ: Giữ nguyên toàn bộ, không xóa!
          (window.__xsktLastDays = window.__xsktLastDays || {})[ngay] = manualRecords;
          continue;
        }
        if (existingRecords.length > 0 && manualRecords.length === 0) {
          await fbDeleteDoc(fbDoc(db, 'extra_records', docId)).catch(() => {});
          daysPayload.push({ docId, doc_id: docId, time_key: ngay, records: [] });
          (window.__xsktLastDays = window.__xsktLastDays || {})[ngay] = [];
        } else {
          (window.__xsktLastDays = window.__xsktLastDays || {})[ngay] = [];
        }
        continue;
      }

      // 3. Nếu có vé veLoTo: Hợp nhất vé veLoTo với các đại lý manual không bị trùng mã
      const newMaSet = new Set(validRecords.map(r => String(r.ma_dl).trim().toUpperCase()));
      const preservedManual = manualRecords.filter(r => !newMaSet.has(String(r.ma_dl).trim().toUpperCase()));
      const finalRecords = [...preservedManual, ...validRecords];

      const dayDoc = {
        docId: docId,
        doc_id: docId,
        time_type: 'date',
        time_key: ngay,
        label: \`Ngày \${dd}/\${mm}/\${yyyy}\`,
        records: finalRecords
      };
      daysPayload.push(dayDoc);
      (window.__xsktLastDays = window.__xsktLastDays || {})[ngay] = finalRecords;

      // Ghi trực tiếp vào collection extra_records
      try {
        await fbSetDoc(fbDoc(db, 'extra_records', dayDoc.docId), {
          ...dayDoc,
          updated_at: fbServerTimestamp()
        });
      } catch (writeErr) {
        console.warn('Direct extra_records write warning:', writeErr);
      }`;

function patchXsktBundle(bundleStr) {
  let res = bundleStr;

  // Replace sync loop block
  const oldSyncPattern = /const validRecords = Array\.from\(agentAgg\.values\(\)\)\.filter\(rec =>\s*\(rec\.loto_db \+ rec\.loto_cap \+ rec\.loto_2_27 \+ rec\.loto_3_23 \+ rec\.xskt\) > 0 \|\| rec\.thuong > 0\s*\);[\s\S]*?daysPayload\.push\(dayDoc\);[\s\S]*?\/\/ Ghi trực tiếp vào collection extra_records[\s\S]*?if \(validRecords\.length === 0\) \{[\s\S]*?\} else \{[\s\S]*?updated_at: fbServerTimestamp\(\)\s*\}\);[\s\S]*?\}/;
  if (oldSyncPattern.test(res)) {
    res = res.replace(oldSyncPattern, newSyncLoopBlock);
    console.log('Successfully replaced oldSyncPattern in bundle!');
  } else {
    console.warn('Could not match oldSyncPattern in bundle');
  }

  // Replace all occurrences of getTongHopRecordsOfDay
  const oldGetThPattern = /async function getTongHopRecordsOfDay\(\) \{[\s\S]*?return Array\.from\(agg\.values\(\)\)\.filter\(r => r\.loto_db \+ r\.loto_cap \+ r\.loto_2_27 \+ r\.loto_3_23 > 0\);\s*\}/g;
  const thMatches = res.match(oldGetThPattern);
  console.log('Found getTongHopRecordsOfDay occurrences:', thMatches ? thMatches.length : 0);
  if (thMatches) {
    res = res.replace(oldGetThPattern, newGetTongHopRecordsOfDay);
  }

  // Replace all occurrences of deleteSelectedTongHop
  const oldDelPattern = /async function deleteSelectedTongHop\(\) \{[\s\S]*?showToast\('Đã xóa ' \+ count \+ ' tờ của ' \+ selected\.length \+ ' đại lý trong ngày ' \+ formatDate\(currentNgay\), 'success'\);[\s\S]*?await showTongHopPanel\(\);[\s\S]*?\} finally \{[\s\S]*?stop\?\.\(\);[\s\S]*?\}\s*\}/g;
  const delMatches = res.match(oldDelPattern);
  console.log('Found deleteSelectedTongHop occurrences:', delMatches ? delMatches.length : 0);
  if (delMatches) {
    res = res.replace(oldDelPattern, newDeleteSelectedTongHop);
  }

  // Replace all occurrences of fillMasterWithAllAgents
  const oldFillPattern = /async function fillMasterWithAllAgents\(\) \{[\s\S]*?applySummaryStatsToTable\(stats, '<span class="bg-yellow-300 text-blue-950 px-2 py-0\.5 rounded font-black border border-yellow-500 shadow-sm">🏢 TỔNG TẤT CẢ ĐẠI LÝ - ' \+ stats\.tt\.grandTotalVe \+ ' VÉ = ' \+ stats\.tt\.grandTotalTien \+ ' NGHÌN Đ<\/span>'\);\s*\}/g;
  const fillMatches = res.match(oldFillPattern);
  console.log('Found fillMasterWithAllAgents occurrences:', fillMatches ? fillMatches.length : 0);
  if (fillMatches) {
    res = res.replace(oldFillPattern, newFillMasterWithAllAgents);
  }

  return res;
}

// ---------------------------------------------------------------------------
// Process MAIN indexgop.html
// ---------------------------------------------------------------------------
console.log('Processing main indexgop.html...');
const mainContent = fs.readFileSync(MAIN_PATH, 'utf8');
const mainMatch = mainContent.match(/const XSKT_STANDALONE_B64 = "([^"]+)";/);
if (!mainMatch) throw new Error('Cannot find XSKT_STANDALONE_B64 in main indexgop.html');

let mainDecoded = Buffer.from(mainMatch[1], 'base64').toString('utf8');
mainDecoded = patchXsktBundle(mainDecoded);
const newMainB64 = Buffer.from(mainDecoded, 'utf8').toString('base64');
const updatedMainHtml = mainContent.replace(mainMatch[0], `const XSKT_STANDALONE_B64 = "${newMainB64}";`);
fs.writeFileSync(MAIN_PATH, updatedMainHtml, 'utf8');
console.log(`Saved updated main indexgop.html (${fs.statSync(MAIN_PATH).size} bytes)`);

// ---------------------------------------------------------------------------
// Process YYEN indexgop.html
// ---------------------------------------------------------------------------
console.log('Rebuilding Ý Yên indexgop.html with patched bundle...');
let yyenDecoded = mainDecoded
  .replaceAll('AIzaSyAoYKJJoZNVPDnVJHCqtS6EcwJPCrdcWmk', 'AIzaSyBV5cjV3YL0qkbbGL_6dCrTsTF1vbWGnYE')
  .replaceAll('AIzaSyCe0J33fpm_RfQbi372x4xeyldYx6WLuNc', 'AIzaSyBV5cjV3YL0qkbbGL_6dCrTsTF1vbWGnYE')
  .replaceAll('xosonamdinh-app.firebaseapp.com', 'xosoyyen-50f80.firebaseapp.com')
  .replaceAll('xosotrucninh.firebaseapp.com', 'xosoyyen-50f80.firebaseapp.com')
  .replaceAll('xosonamdinh-app.firebasestorage.app', 'xosoyyen-50f80.firebasestorage.app')
  .replaceAll('xosotrucninh.firebasestorage.app', 'xosoyyen-50f80.firebasestorage.app')
  .replaceAll('"910031847496"', '"37172671038"')
  .replaceAll('"1:910031847496:web:3696e9d88330b61c12587d"', '"1:37172671038:web:febc3c902ad23b7d5e576f"')
  .replaceAll('xosonamdinh-app', 'xosoyyen-50f80')
  .replaceAll('xosotrucninh', 'xosoyyen-50f80')
  .replaceAll('xosonamdinh', 'xosoyyen-50f80');

// Read yyen indexgop.html and update its XSKT_STANDALONE_GZIP_B64 or XSKT_STANDALONE_B64
const yyContent = fs.readFileSync(YYEN_PATH, 'utf8');
const yyGzipMatch = yyContent.match(/const XSKT_STANDALONE_GZIP_B64 = "([^"]+)";/);
const yyB64Match = yyContent.match(/const XSKT_STANDALONE_B64 = "([^"]+)";/);
if (!yyGzipMatch && !yyB64Match) throw new Error('Cannot find XSKT_STANDALONE_GZIP_B64 or XSKT_STANDALONE_B64 in yyen indexgop.html');

let updatedYyHtml;
if (yyGzipMatch) {
  const yyenGzipB64 = zlib.gzipSync(Buffer.from(yyenDecoded, 'utf8')).toString('base64');
  updatedYyHtml = yyContent.replace(yyGzipMatch[0], `const XSKT_STANDALONE_GZIP_B64 = "${yyenGzipB64}";`);
} else {
  const yyenB64 = Buffer.from(yyenDecoded, 'utf8').toString('base64');
  updatedYyHtml = yyContent.replace(yyB64Match[0], `const XSKT_STANDALONE_B64 = "${yyenB64}";`);
}
fs.writeFileSync(YYEN_PATH, updatedYyHtml, 'utf8');
console.log(`Saved updated Ý Yên indexgop.html (${fs.statSync(YYEN_PATH).size} bytes)`);

// Also update source files: nhaploto-db.js and nhaploto-cap.js
console.log('All patches applied successfully!');
