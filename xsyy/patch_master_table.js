const fs = require('fs');
const zlib = require('zlib');

const DB_PATH = 'C:/inetpub/wwwroot/xskt/js/pages/nhaploto-db.js';
const CAP_PATH = 'C:/inetpub/wwwroot/xskt/js/pages/nhaploto-cap.js';
const MAIN_PATH = 'C:/inetpub/wwwroot/indexgop.html';
const YYEN_PATH = 'C:/inetpub/wwwroot/yyen/indexgop.html';

const newFillMasterWithAllAgentsDb = `async function fillMasterWithAllAgents() {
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

  // Lấy toàn bộ bản ghi tổng hợp từ getTongHopRecordsOfDay (bao gồm cả dữ liệu kiểu cũ)
  let recs = [];
  try {
    recs = await getTongHopRecordsOfDay();
  } catch (_) {}

  if (Array.isArray(recs) && recs.length > 0) {
    let sumDb = 0;
    let sumCap = 0;
    let sum323 = 0;
    let sum227 = 0;
    let sumXskt = 0;
    let sumRev = 0;

    recs.forEach(r => {
      const db = Number(r.loto_db) || 0;
      const cap = Number(r.loto_cap) || 0;
      const l323 = Number(r.loto_3_23) || 0;
      const l227 = Number(r.loto_2_27) || 0;
      const x = Number(r.xskt) || 0;
      sumDb += db;
      sumCap += cap;
      sum323 += l323;
      sum227 += l227;
      sumXskt += x;
      sumRev += (db + cap + l323 + l227 + x);
    });

    const kDb = Math.round(sumDb / 1000);
    const kCap = Math.round(sumCap / 1000);
    const k323 = Math.round(sum323 / 1000);
    const k227 = Math.round(sum227 / 1000);
    const kRev = Math.round(sumRev / 1000);

    // Điền tiền từng loại hình vào dòng Thành Tiền
    stats.tt.dbCong = formatCurrency(kDb);
    stats.tt.capCong = formatCurrency(kCap);
    stats.tt.lo323 = k323 > 0 ? formatCurrency(k323) : 0;
    stats.tt.lo227 = k227 > 0 ? formatCurrency(k227) : 0;
    stats.tt.grandTotalTien = formatCurrency(kRev);

    const bannerHtml = '<span class="bg-yellow-300 text-blue-950 px-2 py-0.5 rounded font-black border border-yellow-500 shadow-sm">🏢 TỔNG TẤT CẢ ĐẠI LÝ - ' + recs.length + ' ĐẠI LÝ = ' + formatCurrency(sumRev) + ' Đ</span>';
    applySummaryStatsToTable(stats, bannerHtml);
    return;
  }

  applySummaryStatsToTable(stats, '<span class="bg-yellow-300 text-blue-950 px-2 py-0.5 rounded font-black border border-yellow-500 shadow-sm">🏢 TỔNG TẤT CẢ ĐẠI LÝ - ' + stats.tt.grandTotalVe + ' VÉ = ' + stats.tt.grandTotalTien + ' NGHÌN Đ</span>');
}`;

const newFillMasterWithAllAgentsCap = `async function fillMasterWithAllAgents() {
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

  // Lấy toàn bộ bản ghi tổng hợp từ getTongHopRecordsOfDay (bao gồm cả dữ liệu kiểu cũ)
  let recs = [];
  try {
    recs = await getTongHopRecordsOfDay();
  } catch (_) {}

  if (Array.isArray(recs) && recs.length > 0) {
    let sumDb = 0;
    let sumCap = 0;
    let sum323 = 0;
    let sum227 = 0;
    let sumXskt = 0;
    let sumRev = 0;

    recs.forEach(r => {
      const db = Number(r.loto_db) || 0;
      const cap = Number(r.loto_cap) || 0;
      const l323 = Number(r.loto_3_23) || 0;
      const l227 = Number(r.loto_2_27) || 0;
      const x = Number(r.xskt) || 0;
      sumDb += db;
      sumCap += cap;
      sum323 += l323;
      sum227 += l227;
      sumXskt += x;
      sumRev += (db + cap + l323 + l227 + x);
    });

    const kDb = Math.round(sumDb / 1000);
    const kCap = Math.round(sumCap / 1000);
    const k323 = Math.round(sum323 / 1000);
    const k227 = Math.round(sum227 / 1000);
    const kRev = Math.round(sumRev / 1000);

    // Điền tiền từng loại hình vào dòng Thành Tiền
    stats.tt.dbCong = formatCurrency(kDb);
    stats.tt.capCong = formatCurrency(kCap);
    stats.tt.lo323 = k323 > 0 ? formatCurrency(k323) : 0;
    stats.tt.lo227 = k227 > 0 ? formatCurrency(k227) : 0;
    stats.tt.grandTotalTien = formatCurrency(kRev);

    const bannerHtml = '<span class="bg-yellow-300 text-blue-950 px-2 py-0.5 rounded font-black border border-yellow-500 shadow-sm">🏢 TỔNG TẤT CẢ ĐẠI LÝ - ' + recs.length + ' ĐẠI LÝ = ' + formatCurrency(sumRev) + ' Đ</span>';
    applySummaryStatsToTableCap(stats, bannerHtml);
    return;
  }

  applySummaryStatsToTableCap(stats, '<span class="bg-yellow-300 text-blue-950 px-2 py-0.5 rounded font-black border border-yellow-500 shadow-sm">🏢 TỔNG TẤT CẢ ĐẠI LÝ - ' + stats.tt.grandTotalVe + ' VÉ = ' + stats.tt.grandTotalTien + ' NGHÌN Đ</span>');
}`;

// 1. Update DB_PATH
let dbContent = fs.readFileSync(DB_PATH, 'utf8');
const fillPatternDb = /async function fillMasterWithAllAgents\(\) \{[\s\S]*?applySummaryStatsToTable\(stats, [\s\S]*?\);\s*\}/;
if (fillPatternDb.test(dbContent)) {
  dbContent = dbContent.replace(fillPatternDb, newFillMasterWithAllAgentsDb);
  fs.writeFileSync(DB_PATH, dbContent, 'utf8');
  console.log('Updated ' + DB_PATH);
}

// 2. Update CAP_PATH
let capContent = fs.readFileSync(CAP_PATH, 'utf8');
const fillPatternCap = /async function fillMasterWithAllAgents\(\) \{[\s\S]*?applySummaryStatsToTableCap\(stats, [\s\S]*?\);\s*\}/;
if (fillPatternCap.test(capContent)) {
  capContent = capContent.replace(fillPatternCap, newFillMasterWithAllAgentsCap);
  fs.writeFileSync(CAP_PATH, capContent, 'utf8');
  console.log('Updated ' + CAP_PATH);
}

// 3. Update MAIN_PATH and YYEN_PATH
[MAIN_PATH, YYEN_PATH].forEach(filePath => {
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, 'utf8');
  const gzipMatch = content.match(/const XSKT_STANDALONE_GZIP_B64 = "([^"]+)";/);
  const b64Match = content.match(/const XSKT_STANDALONE_B64 = "([^"]+)";/);
  if (!gzipMatch && !b64Match) return;

  let decoded = gzipMatch
    ? zlib.gunzipSync(Buffer.from(gzipMatch[1], 'base64')).toString('utf8')
    : Buffer.from(b64Match[1], 'base64').toString('utf8');

  // Replace fillMasterWithAllAgents in decoded
  decoded = decoded.replace(fillPatternDb, newFillMasterWithAllAgentsDb);
  decoded = decoded.replace(fillPatternCap, newFillMasterWithAllAgentsCap);

  // Validate module script syntax
  const modScriptMatch = decoded.match(/<script type="module">([\s\S]*?)<\/script>/i);
  if (modScriptMatch) {
    let modCode = modScriptMatch[1];
    modCode = modCode.replace(/import\s*\{[\s\S]*?\}\s*from\s*['"][^'"]+['"];/g, m => '\n'.repeat(m.split('\n').length - 1));
    modCode = modCode.replace(/import\s+.*?from\s+['"][^'"]+['"];/g, '');
    try {
      new Function(modCode);
      console.log(`Validation OK for ${filePath}!`);
    } catch (e) {
      console.error(`Validation ERROR for ${filePath}:`, e.message);
    }
  }

  if (gzipMatch) {
    const newGzipB64 = zlib.gzipSync(Buffer.from(decoded, 'utf8')).toString('base64');
    content = content.replace(gzipMatch[0], `const XSKT_STANDALONE_GZIP_B64 = "${newGzipB64}";`);
  } else {
    const newB64 = Buffer.from(decoded, 'utf8').toString('base64');
    content = content.replace(b64Match[0], `const XSKT_STANDALONE_B64 = "${newB64}";`);
  }
  fs.writeFileSync(filePath, content, 'utf8');
  console.log(`Saved ${filePath} (${fs.statSync(filePath).size} bytes)`);
});
