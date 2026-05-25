/**
 * Renders lease form pages with custom field values over the template.
 * Positions match PDF coordinates (612 × 792 pt).
 */
(function (global) {
  var PAGE_WIDTH_PT = 612;

  var FIELD_BG = "#ededed";
  var FIELD_FONT = "Helvetica, Arial, sans-serif";
  var TEXT_TOP_OFFSET_PX = 6;
  var PLOT_BG_TOP_INSET_PX = 3;
  var MIN_FONT_PT = 5;
  var MAX_FONT_PT = 8;

  /** Default plot cell in PDF points. 60pt ~= 150px on the 1530px template image. */
  var PLOT_BLOCK = { x: 398, y: 493.5, coverW: 65, coverH: 20, fontSize: 8 };
  /* Covers the full English Type row while preserving the original 8pt look. */
  var TYPE_BLOCK = { x: 78, y: 516.5, coverW: 128, coverH: 20, fontSize: 8 };
  /* Covers the English Use row in the left cell. */
  var USE_BLOCK = { x: 77, y: 562.5, coverW: 107, coverH: 12, fontSize: 8 };
  /* Covers the Project Name value area in the right cell. */
  var PROJECT_BLOCK = { x: 367, y: 561.5, coverW: 97, coverH: 22, fontSize: 8 };

  /** Overlays per page: key must match values passed to buildPages */
  var PAGE_FIELDS = {
    1: [
      { key: "ownerName", x: 115, y: 199.5, coverW: 220, coverH: 14, fontSize: 8, uppercase: true },
      { key: "propertyStatus", x: 133, y: 498.5, coverW: 85, coverH: 14, fontSize: 8, uppercase: true },
      { key: "areaValue", x: 98, y: 544.5, coverW: 62, coverH: 14, fontSize: 8, uppercase: true },
      { key: "estimatedBudget", x: 177, y: 591.5, coverW: 78, coverH: 14, fontSize: 8, uppercase: true, textOffset: 5 },
      { key: "ownersAssociationNo", x: 370, y: 611, coverW: 70, coverH: 14, fontSize: 8, uppercase: false, textOffset: 5 },
      { key: "carParks", x: 143, y: 630.5, coverW: 28, coverH: 14, fontSize: 8, uppercase: false, textOffset: 5 },
    ],
    2: [
      { key: "agreementStartDate", x: 158.2, y: 179.6, coverW: 56, coverH: 14, fontSize: 8, uppercase: false, textOffset: 5 },
      { key: "agreementEndDate", x: 158.6, y: 198.8, coverW: 56, coverH: 14, fontSize: 8, uppercase: false, textOffset: 5 },
      { key: "firstPartyDate", x: 99, y: 382.4, coverW: 40, coverH: 14, fontSize: 8, uppercase: false, textOffset: 5 },
      { key: "secondPartyDate", x: 99, y: 503.4, coverW: 40, coverH: 14, fontSize: 8, uppercase: false, textOffset: 5 },
      { key: "ownerName", x: 104, y: 466.5, coverW: 220, coverH: 14, fontSize: 8, uppercase: true },
    ],
  };

  function getTodayDateString() {
    var today = new Date();
    return (
      String(today.getMonth() + 1) +
      "-" +
      String(today.getDate()) +
      "-" +
      String(today.getFullYear())
    );
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve(img);
      };
      img.onerror = function () {
        reject(new Error("Could not load: " + src));
      };
      img.src = src;
    });
  }

  function setFont(ctx, fontPx) {
    ctx.font = fontPx + "px " + FIELD_FONT;
  }

  function textWidth(ctx, text, fontPx) {
    setFont(ctx, fontPx);
    return ctx.measureText(text).width;
  }

  /** Pick largest font (down to min) so every line fits maxWidth */
  function fitFontSize(ctx, lines, maxWidth, maxFontPx, minFontPx) {
    var fontPx = maxFontPx;
    while (fontPx >= minFontPx) {
      var ok = true;
      for (var i = 0; i < lines.length; i++) {
        if (lines[i] && textWidth(ctx, lines[i], fontPx) > maxWidth) {
          ok = false;
          break;
        }
      }
      if (ok) return fontPx;
      fontPx -= 0.25;
    }
    return minFontPx;
  }

  /** Break long text into lines that fit maxWidth at fontPx */
  function wrapLines(ctx, text, maxWidth, fontPx) {
    var words = String(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [];

    var out = [];
    var line = words[0];
    for (var i = 1; i < words.length; i++) {
      var next = line + " " + words[i];
      if (textWidth(ctx, next, fontPx) <= maxWidth) {
        line = next;
      } else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
    return out;
  }

  /**
   * Plot rule:
   * - if combined text length (including spaces) is <= 12, keep one line
   * - otherwise, put as many complete words as fit within 12 chars on line 1
   * - the remaining words go on line 2
   */
  function buildPlotLines(ctx, line1, line2, maxWidth, maxFontPx, minFontPx) {
    var combined = [line1, line2].filter(Boolean).join(" ").trim();
    if (!combined) return { lines: [], fontPx: maxFontPx };

    var lines;
    if (combined.length <= 12) {
      lines = [combined];
    } else {
      var words = combined.split(/\s+/).filter(Boolean);
      var firstLine = "";
      var splitIndex = 0;

      for (var i = 0; i < words.length; i++) {
        var candidate = firstLine ? firstLine + " " + words[i] : words[i];
        if (candidate.length <= 12 || !firstLine) {
          firstLine = candidate;
          splitIndex = i + 1;
        } else {
          break;
        }
      }

      var secondLine = words.slice(splitIndex).join(" ");
      lines = [firstLine];
      if (secondLine) {
        lines.push(secondLine);
      }
    }

    return {
      lines: lines,
      fontPx: fitFontSize(ctx, lines, maxWidth, maxFontPx, minFontPx),
    };
  }

  function drawFittedTextBlock(
    ctx,
    x,
    y,
    w,
    h,
    lines,
    maxFontPt,
    minFontPt,
    scale,
    textOffsetPx,
    bgTopInsetPx,
    align
  ) {
    textOffsetPx = textOffsetPx == null ? TEXT_TOP_OFFSET_PX : textOffsetPx;
    bgTopInsetPx = bgTopInsetPx == null ? 0 : bgTopInsetPx;
    align = align || "left";

    ctx.fillStyle = FIELD_BG;
    ctx.fillRect(x, y + bgTopInsetPx, w, Math.max(0, h - bgTopInsetPx));

    lines = lines.filter(function (l) {
      return l && String(l).trim();
    });
    if (!lines.length) return;

    var pad = 1 * scale;
    var maxW = w - pad * 2;
    var maxFontPx = maxFontPt * scale;
    var minFontPx = minFontPt * scale;

    var fontPx = fitFontSize(ctx, lines, maxW, maxFontPx, minFontPx);
    var lineStep = fontPx * 1.12;
    var totalH = lines.length * lineStep;
    if (totalH > h - pad) {
      fontPx = Math.max(minFontPx, ((h - pad) / lines.length) / 1.12);
      lineStep = fontPx * 1.12;
    }

    ctx.fillStyle = "#000000";
    setFont(ctx, fontPx);
    ctx.textBaseline = "top";

    var cy =
      align === "center"
        ? y + bgTopInsetPx + Math.max(0, (h - bgTopInsetPx - totalH) / 2)
        : y + textOffsetPx;
    for (var i = 0; i < lines.length; i++) {
      var lineX = x + pad;
      if (align === "center") {
        lineX = x + Math.max(pad, (w - textWidth(ctx, lines[i], fontPx)) / 2);
      }
      ctx.fillText(lines[i], lineX, cy);
      cy += lineStep;
    }
  }

  function drawPlotBlock(ctx, values, scale) {
    var line1 = String(values.plotNumber || "")
      .trim()
      .toUpperCase();
    var line2 = String(values.plotArea || "")
      .trim()
      .toUpperCase();

    var x = PLOT_BLOCK.x * scale;
    var y = PLOT_BLOCK.y * scale;
    var w = PLOT_BLOCK.coverW * scale;
    var h = PLOT_BLOCK.coverH * scale;
    var maxW = w - 2 * scale;
    var maxFontPx = PLOT_BLOCK.fontSize * scale;
    var minFontPx = MIN_FONT_PT * scale;

    var built = buildPlotLines(ctx, line1, line2, maxW, maxFontPx, minFontPx);
    drawFittedTextBlock(
      ctx,
      x,
      y,
      w,
      h,
      built.lines,
      PLOT_BLOCK.fontSize,
      MIN_FONT_PT,
      scale,
      TEXT_TOP_OFFSET_PX,
      PLOT_BG_TOP_INSET_PX,
      "center"
    );
  }

  function buildTypeLines(propertyType) {
    var type = String(propertyType || "").trim().toLowerCase();
    var mark = function (name) {
      return type === name ? "(✓)" : "( )";
    };

    return [
      "Type: Villa " + mark("villa") + " Apartment " + mark("apartment") + " Shop " + mark("shop"),
      "Office" + mark("office") + " Warehouse " + mark("warehouse") + " Other " + mark("other"),
    ];
  }

  function drawTypeBlock(ctx, values, scale) {
    var x = TYPE_BLOCK.x * scale;
    var y = TYPE_BLOCK.y * scale;
    var w = TYPE_BLOCK.coverW * scale;
    var h = TYPE_BLOCK.coverH * scale;
    var lines = buildTypeLines(values.propertyType);

    drawFittedTextBlock(
      ctx,
      x,
      y,
      w,
      h,
      lines,
      TYPE_BLOCK.fontSize,
      TYPE_BLOCK.fontSize,
      scale,
      TEXT_TOP_OFFSET_PX,
      0
    );
  }

  function buildUseLines(propertyUse) {
    var use = String(propertyUse || "").trim().toLowerCase();
    var mark = function (name) {
      return use === name ? "(✓)" : "( )";
    };

    return ["Use: COM " + mark("com") + " RES " + mark("res") + " Other " + mark("other")];
  }

  function drawUseBlock(ctx, values, scale) {
    var x = USE_BLOCK.x * scale;
    var y = USE_BLOCK.y * scale;
    var w = USE_BLOCK.coverW * scale;
    var h = USE_BLOCK.coverH * scale;
    var lines = buildUseLines(values.propertyUse);

    drawFittedTextBlock(
      ctx,
      x,
      y,
      w,
      h,
      lines,
      USE_BLOCK.fontSize,
      USE_BLOCK.fontSize,
      scale,
      TEXT_TOP_OFFSET_PX,
      0
    );
  }

  function buildProjectLines(ctx, projectName, maxWidth, maxFontPx, minFontPx) {
    var text = String(projectName || "")
      .trim()
      .toUpperCase();
    if (!text) return { lines: [], fontPx: maxFontPx };

    var lines = wrapLines(ctx, text, maxWidth, minFontPx);
    if (!lines.length) lines = [text];

    return {
      lines: lines,
      fontPx: fitFontSize(ctx, lines, maxWidth, maxFontPx, minFontPx),
    };
  }

  function drawProjectBlock(ctx, values, scale) {
    var x = PROJECT_BLOCK.x * scale;
    var y = PROJECT_BLOCK.y * scale;
    var w = PROJECT_BLOCK.coverW * scale;
    var h = PROJECT_BLOCK.coverH * scale;
    var maxW = w - 2 * scale;
    var maxFontPx = PROJECT_BLOCK.fontSize * scale;
    var minFontPx = MIN_FONT_PT * scale;
    var built = buildProjectLines(ctx, values.projectName, maxW, maxFontPx, minFontPx);

    drawFittedTextBlock(
      ctx,
      x,
      y,
      w,
      h,
      built.lines,
      PROJECT_BLOCK.fontSize,
      MIN_FONT_PT,
      scale,
      TEXT_TOP_OFFSET_PX,
      0
    );
  }

  function drawField(ctx, field, value, scale) {
    var text = value == null ? "" : String(value).trim();

    if (field.uppercase) {
      text = text.toUpperCase();
    }

    var x = field.x * scale;
    var y = field.y * scale;
    var coverW = field.coverW * scale;
    var coverH = field.coverH * scale;
    var maxFontPt = field.fontSize || MAX_FONT_PT;
    var textOffset = field.textOffset == null ? TEXT_TOP_OFFSET_PX : field.textOffset;

    drawFittedTextBlock(ctx, x, y, coverW, coverH, [text], maxFontPt, MIN_FONT_PT, scale, textOffset);
  }

  function renderPage(pageNum, values, imageSrc) {
    var fields = PAGE_FIELDS[pageNum];
    if (!fields) {
      return Promise.reject(new Error("Unknown page: " + pageNum));
    }

    return loadImage(imageSrc).then(function (img) {
      var canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      var scale = img.width / PAGE_WIDTH_PT;
      var ctx = canvas.getContext("2d");

      ctx.drawImage(img, 0, 0);

      if (pageNum === 1) {
        drawPlotBlock(ctx, values, scale);
        drawTypeBlock(ctx, values, scale);
        drawUseBlock(ctx, values, scale);
        drawProjectBlock(ctx, values, scale);
      }

      fields.forEach(function (field) {
        drawField(ctx, field, values[field.key], scale);
      });

      return canvas.toDataURL("image/png");
    });
  }

  function buildPages(values) {
    values = values || {};
    if (!values.firstPartyDate) {
      values.firstPartyDate = getTodayDateString();
    }
    if (!values.secondPartyDate) {
      values.secondPartyDate = getTodayDateString();
    }
    return Promise.all([
      renderPage(1, values, "assets/form-page1.png"),
      renderPage(2, values, "assets/form-page2.png"),
    ]);
  }

  function sanitizeFilename(name) {
    return String(name)
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 60) || "document";
  }

  function fillPdfContainer(container, dataUrls) {
    container.innerHTML = "";
    dataUrls.forEach(function (src) {
      var section = document.createElement("section");
      section.className = "form-page";
      var img = document.createElement("img");
      img.src = src;
      img.alt = "";
      section.appendChild(img);
      container.appendChild(section);
    });
  }

  global.FormPdf = {
    buildPages: buildPages,
    fillPdfContainer: fillPdfContainer,
    sanitizeFilename: sanitizeFilename,
  };
})(window);
