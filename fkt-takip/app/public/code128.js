/* Code128 (B ve C kod setleri) SVG ureticisi - harici kutuphane yok */
(function (g) {
  'use strict';
  var P = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
  var START_B = 104, START_C = 105, CODE_B = 100, CODE_C = 99, STOP = 106;

  function encode(text) {
    text = String(text);
    for (var i = 0; i < text.length; i++) { var c = text.charCodeAt(i); if (c < 32 || c > 126) throw new Error('Code128: desteklenmeyen karakter ' + text[i]); }
    var codes = [];
    var digitsRun = function (s, pos) { var n = 0; while (pos + n < s.length && /[0-9]/.test(s[pos + n])) n++; return n; };
    var set = null, i2 = 0;
    var startRun = digitsRun(text, 0);
    if (startRun >= 4 && startRun % 2 === 0 || startRun === text.length && startRun >= 2 && startRun % 2 === 0) { codes.push(START_C); set = 'C'; } else { codes.push(START_B); set = 'B'; }
    while (i2 < text.length) {
      var run = digitsRun(text, i2);
      if (set === 'C') {
        if (run >= 2) { codes.push(+text.substr(i2, 2)); i2 += 2; continue; }
        codes.push(CODE_B); set = 'B'; continue;
      }
      if (run >= 6 && run % 2 === 0 || (run >= 4 && run % 2 === 0 && i2 + run === text.length)) { codes.push(CODE_C); set = 'C'; continue; }
      codes.push(text.charCodeAt(i2) - 32); i2++;
    }
    var sum = codes[0];
    for (var k = 1; k < codes.length; k++) sum += codes[k] * k;
    codes.push(sum % 103);
    codes.push(STOP);
    return codes;
  }

  /** opts: height (px), module (px), quiet (modul), text (bool) */
  function svg(text, opts) {
    opts = opts || {};
    var m = opts.module || 2, h = opts.height || 60, q = (opts.quiet || 10) * m;
    var codes = encode(text);
    var x = q, rects = '';
    codes.forEach(function (c) {
      var p = P[c];
      for (var j = 0; j < p.length; j++) {
        var w = (+p[j]) * m;
        if (j % 2 === 0) rects += '<rect x="' + x + '" y="0" width="' + w + '" height="' + h + '"/>';
        x += w;
      }
    });
    var W = x + q;
    var th = opts.text === false ? 0 : 16;
    var label = th ? '<text x="' + (W / 2) + '" y="' + (h + 14) + '" text-anchor="middle" font-family="monospace" font-size="14">' + String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</text>' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" class="barcode" viewBox="0 0 ' + W + ' ' + (h + th) + '" width="' + W + '" height="' + (h + th) + '" role="img" aria-label="Barkod ' + String(text).replace(/"/g, '') + '"><rect width="' + W + '" height="' + (h + th) + '" fill="#fff"/><g fill="#000">' + rects + '</g>' + label + '</svg>';
  }
  g.Code128 = { encode: encode, svg: svg };
  if (typeof module !== 'undefined') module.exports = g.Code128;
})(typeof window !== 'undefined' ? window : globalThis);
