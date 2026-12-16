(function () {
  "use strict";

  const data = window.SALES_MODEL_DATA;
  if (!data) {
    console.error("SALES_MODEL_DATA not loaded. Ensure assets/model_data.js is present.");
    return;
  }

  const FEATURE_LABELS = {
    month_index: "Month Trend",
    tv_ad_spend_k: "TV Ad Spend ($k)",
    digital_ad_spend_k: "Digital Spend ($k)",
    discount_pct: "Discount (%)",
    seasonality_index: "Seasonality Index",
  };

  const CODE_SNIPPETS = {
    train: `class LinearRegressionOLS:
    """Ordinary Least Squares Multiple Linear Regression implemented with NumPy."""

    def fit(self, X: pd.DataFrame, y: pd.Series) -> "LinearRegressionOLS":
        self.feature_names_ = list(X.columns)
        X_mat = X.to_numpy(dtype=float)
        y_vec = y.to_numpy(dtype=float)

        ones = np.ones((X_mat.shape[0], 1), dtype=float)
        X_design = np.hstack([ones, X_mat])

        theta, *_ = np.linalg.lstsq(X_design, y_vec, rcond=None)
        self.intercept_ = float(theta[0])
        self.coefficients_ = theta[1:]

        residuals = y_vec - self.predict(X)
        dof = max(1, len(y_vec) - X_design.shape[1])
        self.residual_std_ = float(np.sqrt(np.sum(residuals ** 2) / dof))
        return self

    def predict(self, X: pd.DataFrame | np.ndarray) -> np.ndarray:
        X_mat = X.to_numpy(dtype=float) if isinstance(X, pd.DataFrame) else np.asarray(X, dtype=float)
        return self.intercept_ + X_mat @ self.coefficients_`,
    cli: `# Train the model, run chronological 80/20 evaluation, and export artifacts
python3 ml_sales_prediction/train_model.py

# Run unit tests
python3 -m unittest discover -s ml_sales_prediction -v

# Predict future monthly sales from the command line
python3 ml_sales_prediction/predict.py \\
  --month-index 61 \\
  --tv 32.0 \\
  --digital 31.0 \\
  --discount 10.0 \\
  --seasonality 1.05`,
  };

  let currentRange = "all";

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function hydrateSummary() {
    const { metrics, model, future_forecast } = data;
    document.getElementById("kpi-train-r2").textContent = metrics.train.r2.toFixed(4);
    document.getElementById("kpi-test-r2").textContent = metrics.test.r2.toFixed(4);
    document.getElementById("kpi-test-mae").textContent = `$${metrics.test.mae.toFixed(2)}k`;
    document.getElementById("kpi-test-mape").textContent = `${metrics.test.mape_pct}% MAPE`;
    document.getElementById("kpi-horizon").textContent = `${future_forecast.length} Months`;

    const c = model.coefficients;
    document.getElementById("hero-equation").textContent =
      `ŷ = ${model.intercept.toFixed(2)} + ${c.month_index.toFixed(2)}·Month + ` +
      `${c.tv_ad_spend_k.toFixed(2)}·TV + ${c.digital_ad_spend_k.toFixed(2)}·Digital + ` +
      `${c.discount_pct.toFixed(2)}·Disc + ${c.seasonality_index.toFixed(2)}·Season`;

    document.getElementById("coef-intercept").textContent = `β₀ = ${model.intercept.toFixed(4)}`;
    document.getElementById("coef-rse").textContent = `σ = ${model.residual_std.toFixed(4)}`;

    const metricsBody = document.getElementById("metrics-table-body");
    metricsBody.innerHTML = `
      <tr>
        <td>R² (Variance Explained)</td>
        <td class="mono">${metrics.train.r2.toFixed(4)}</td>
        <td class="mono">${metrics.test.r2.toFixed(4)}</td>
        <td>Strong generalization on unseen months</td>
      </tr>
      <tr>
        <td>RMSE ($k)</td>
        <td class="mono">$${metrics.train.rmse.toFixed(3)}k</td>
        <td class="mono">$${metrics.test.rmse.toFixed(3)}k</td>
        <td>Low root mean squared deviation</td>
      </tr>
      <tr>
        <td>MAE ($k)</td>
        <td class="mono">$${metrics.train.mae.toFixed(3)}k</td>
        <td class="mono">$${metrics.test.mae.toFixed(3)}k</td>
        <td>Average monthly error under $${Math.ceil(metrics.test.mae)}k</td>
      </tr>
      <tr>
        <td>MAPE (%)</td>
        <td class="mono">${metrics.train.mape_pct}%</td>
        <td class="mono">${metrics.test.mape_pct}%</td>
        <td>Sub-2% relative forecast error</td>
      </tr>
    `;

    // Coefficient bars (normalize on log/relative visual scale so seasonality_index vs month_index are legible)
    const entries = Object.entries(model.coefficients);
    const maxVal = Math.max(...entries.map(([, v]) => Math.abs(v)));
    const coefWrap = document.getElementById("coef-bars");
    coefWrap.innerHTML = entries
      .map(([feat, val]) => {
        const pct = Math.max(8, (Math.abs(val) / maxVal) * 100);
        return `
          <div class="coef-row">
            <span class="coef-name">${feat}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
            <span class="coef-val">+${val.toFixed(4)}</span>
          </div>
        `;
      })
      .join("");

    // Forecast table
    const fBody = document.getElementById("forecast-table-body");
    fBody.innerHTML = future_forecast
      .map(
        (row) => `
        <tr>
          <td class="mono">${row.date}</td>
          <td class="mono">$${row.tv_ad_spend_k.toFixed(1)}k / $${row.digital_ad_spend_k.toFixed(1)}k</td>
          <td class="mono">${row.seasonality_index.toFixed(2)}</td>
          <td class="mono accent-amber"><strong>$${row.predicted_sales_k.toFixed(2)}k</strong></td>
          <td class="mono">$${row.ci_lower_k.toFixed(1)}–$${row.ci_upper_k.toFixed(1)}k</td>
        </tr>
      `
      )
      .join("");
  }

  function svgEl(tag, attrs = {}, text = "") {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    if (text) el.textContent = text;
    return el;
  }

  function renderTimelineChart() {
    const svg = document.getElementById("timeline-chart");
    const tooltip = document.getElementById("timeline-tooltip");
    svg.innerHTML = "";

    const hist =
      currentRange === "recent"
        ? data.historical.slice(-12)
        : data.historical;
    const future = data.future_forecast;

    const combined = [
      ...hist.map((d) => ({ ...d, kind: "historical" })),
      ...future.map((d) => ({ ...d, kind: "future" })),
    ];

    const W = 920;
    const H = 360;
    const pad = { top: 24, right: 26, bottom: 44, left: 58 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const yValues = combined.flatMap((d) =>
      d.kind === "historical"
        ? [d.actual_sales_k, d.predicted_sales_k]
        : [d.ci_lower_k, d.ci_upper_k]
    );
    const yMin = Math.floor((Math.min(...yValues) - 10) / 10) * 10;
    const yMax = Math.ceil((Math.max(...yValues) + 10) / 10) * 10;

    const xScale = (i) => pad.left + (i / Math.max(1, combined.length - 1)) * plotW;
    const yScale = (v) => pad.top + ((yMax - v) / (yMax - yMin)) * plotH;

    const borderColor = cssVar("--border");
    const textSoft = cssVar("--text-soft");
    const emerald = cssVar("--emerald");
    const primary = cssVar("--primary");
    const amber = cssVar("--amber");

    // Y Gridlines
    const ticks = 5;
    for (let t = 0; t <= ticks; t++) {
      const val = yMin + ((yMax - yMin) * t) / ticks;
      const y = yScale(val);
      svg.appendChild(svgEl("line", { x1: pad.left, y1: y, x2: W - pad.right, y2: y, stroke: borderColor, "stroke-dasharray": "4 4" }));
      svg.appendChild(
        svgEl("text", { x: pad.left - 10, y: y + 4, fill: textSoft, "font-size": 11, "text-anchor": "end" }, `$${Math.round(val)}k`)
      );
    }

    // Train/Test split vertical marker (if visible)
    const testStartIdx = combined.findIndex((d) => d.kind === "historical" && d.split === "test");
    if (testStartIdx > 0) {
      const tx = xScale(testStartIdx);
      svg.appendChild(svgEl("line", { x1: tx, y1: pad.top, x2: tx, y2: H - pad.bottom, stroke: primary, "stroke-opacity": 0.35, "stroke-dasharray": "5 4" }));
      svg.appendChild(svgEl("text", { x: tx + 6, y: pad.top + 14, fill: primary, "font-size": 11 }, "Test Split"));
    }

    // Forecast start marker
    const forecastStartIdx = hist.length;
    const fx = xScale(forecastStartIdx);
    svg.appendChild(
      svgEl("rect", {
        x: fx,
        y: pad.top,
        width: W - pad.right - fx,
        height: plotH,
        fill: amber,
        "fill-opacity": 0.06,
      })
    );
    svg.appendChild(svgEl("line", { x1: fx, y1: pad.top, x2: fx, y2: H - pad.bottom, stroke: amber, "stroke-opacity": 0.55, "stroke-dasharray": "5 4" }));
    svg.appendChild(svgEl("text", { x: fx + 6, y: pad.top + 14, fill: amber, "font-size": 11 }, "Future Forecast"));

    // 95% CI shaded band connecting last historical predicted point to future forecast
    const bandPoints = [
      {
        idx: hist.length - 1,
        upper: hist[hist.length - 1].predicted_sales_k,
        lower: hist[hist.length - 1].predicted_sales_k,
      },
      ...future.map((d, k) => ({
        idx: hist.length + k,
        upper: d.ci_upper_k,
        lower: d.ci_lower_k,
      })),
    ];
    const upperPath = bandPoints.map((p) => `${xScale(p.idx)},${yScale(p.upper)}`).join(" ");
    const lowerPath = [...bandPoints]
      .reverse()
      .map((p) => `${xScale(p.idx)},${yScale(p.lower)}`)
      .join(" ");
    svg.appendChild(
      svgEl("polygon", {
        points: `${upperPath} ${lowerPath}`,
        fill: amber,
        "fill-opacity": 0.18,
      })
    );

    // Historical Predicted line
    const predPath = hist
      .map((d, i) => `${i === 0 ? "M" : "L"}${xScale(i).toFixed(1)},${yScale(d.predicted_sales_k).toFixed(1)}`)
      .join(" ");
    svg.appendChild(svgEl("path", { d: predPath, fill: "none", stroke: primary, "stroke-width": 2.2 }));

    // Historical Actual line
    const actualPath = hist
      .map((d, i) => `${i === 0 ? "M" : "L"}${xScale(i).toFixed(1)},${yScale(d.actual_sales_k).toFixed(1)}`)
      .join(" ");
    svg.appendChild(svgEl("path", { d: actualPath, fill: "none", stroke: emerald, "stroke-width": 2.4 }));

    // Future Forecast line connecting from last historical predicted
    const futureLinePoints = [
      { idx: hist.length - 1, val: hist[hist.length - 1].predicted_sales_k },
      ...future.map((d, k) => ({ idx: hist.length + k, val: d.predicted_sales_k })),
    ];
    const futurePath = futureLinePoints
      .map((p, i) => `${i === 0 ? "M" : "L"}${xScale(p.idx).toFixed(1)},${yScale(p.val).toFixed(1)}`)
      .join(" ");
    svg.appendChild(svgEl("path", { d: futurePath, fill: "none", stroke: amber, "stroke-width": 2.8, "stroke-dasharray": "6 4" }));

    // X axis labels
    const labelStep = combined.length > 24 ? 6 : 2;
    combined.forEach((d, i) => {
      if (i % labelStep === 0 || i === combined.length - 1) {
        svg.appendChild(
          svgEl(
            "text",
            { x: xScale(i), y: H - 16, fill: textSoft, "font-size": 10.5, "text-anchor": "middle" },
            d.date
          )
        );
      }
    });

    // Interactive hover points
    combined.forEach((d, i) => {
      const cx = xScale(i);
      const cy = yScale(d.kind === "historical" ? d.actual_sales_k : d.predicted_sales_k);
      const dotColor = d.kind === "historical" ? emerald : amber;

      svg.appendChild(svgEl("circle", { cx, cy, r: d.kind === "future" ? 4.2 : 2.8, fill: dotColor }));

      const hit = svgEl("circle", { cx, cy, r: 10, fill: "transparent", style: "cursor:pointer" });
      hit.addEventListener("mouseenter", () => {
        tooltip.hidden = false;
        if (d.kind === "historical") {
          tooltip.innerHTML = `
            <strong>${d.date}</strong> <span style="opacity:.7">(${d.split})</span><br/>
            Actual: <strong style="color:${emerald}">$${d.actual_sales_k.toFixed(2)}k</strong><br/>
            Predicted: <strong style="color:${primary}">$${d.predicted_sales_k.toFixed(2)}k</strong><br/>
            TV: $${d.tv_ad_spend_k}k · Digital: $${d.digital_ad_spend_k}k
          `;
        } else {
          tooltip.innerHTML = `
            <strong>${d.date}</strong> <span style="color:${amber}">(Forecast)</span><br/>
            Predicted: <strong style="color:${amber}">$${d.predicted_sales_k.toFixed(2)}k</strong><br/>
            95% CI: $${d.ci_lower_k.toFixed(1)}k – $${d.ci_upper_k.toFixed(1)}k<br/>
            TV: $${d.tv_ad_spend_k}k · Digital: $${d.digital_ad_spend_k}k
          `;
        }
        const leftPct = Math.min(76, Math.max(4, (cx / W) * 100));
        const topPct = Math.max(6, ((cy - 55) / H) * 100);
        tooltip.style.left = `${leftPct}%`;
        tooltip.style.top = `${topPct}%`;
      });
      hit.addEventListener("mouseleave", () => {
        tooltip.hidden = true;
      });
      svg.appendChild(hit);
    });
  }

  function renderScatterChart() {
    const svg = document.getElementById("scatter-chart");
    const tooltip = document.getElementById("scatter-tooltip");
    svg.innerHTML = "";

    const W = 440;
    const H = 340;
    const pad = { top: 22, right: 24, bottom: 44, left: 54 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const vals = data.historical.flatMap((d) => [d.actual_sales_k, d.predicted_sales_k]);
    const minV = Math.floor((Math.min(...vals) - 8) / 10) * 10;
    const maxV = Math.ceil((Math.max(...vals) + 8) / 10) * 10;

    const xScale = (v) => pad.left + ((v - minV) / (maxV - minV)) * plotW;
    const yScale = (v) => pad.top + ((maxV - v) / (maxV - minV)) * plotH;

    const borderColor = cssVar("--border");
    const textSoft = cssVar("--text-soft");
    const emerald = cssVar("--emerald");
    const primary = cssVar("--primary");

    for (let t = 0; t <= 4; t++) {
      const val = minV + ((maxV - minV) * t) / 4;
      const y = yScale(val);
      const x = xScale(val);
      svg.appendChild(svgEl("line", { x1: pad.left, y1: y, x2: W - pad.right, y2: y, stroke: borderColor, "stroke-dasharray": "4 4" }));
      svg.appendChild(svgEl("text", { x: pad.left - 8, y: y + 4, fill: textSoft, "font-size": 10.5, "text-anchor": "end" }, `$${Math.round(val)}k`));
      svg.appendChild(svgEl("text", { x, y: H - 18, fill: textSoft, "font-size": 10.5, "text-anchor": "middle" }, `$${Math.round(val)}k`));
    }

    // Parity line y = x
    svg.appendChild(
      svgEl("line", {
        x1: xScale(minV),
        y1: yScale(minV),
        x2: xScale(maxV),
        y2: yScale(maxV),
        stroke: textSoft,
        "stroke-width": 1.5,
        "stroke-dasharray": "5 4",
      })
    );

    svg.appendChild(svgEl("text", { x: W / 2, y: H - 4, fill: textSoft, "font-size": 11, "text-anchor": "middle" }, "Actual Sales ($k)"));

    data.historical.forEach((d) => {
      const cx = xScale(d.actual_sales_k);
      const cy = yScale(d.predicted_sales_k);
      const color = d.split === "test" ? primary : emerald;
      const dot = svgEl("circle", {
        cx,
        cy,
        r: d.split === "test" ? 4.8 : 3.8,
        fill: color,
        "fill-opacity": 0.85,
        style: "cursor:pointer",
      });
      dot.addEventListener("mouseenter", () => {
        tooltip.hidden = false;
        const err = d.actual_sales_k - d.predicted_sales_k;
        tooltip.innerHTML = `
          <strong>${d.date}</strong> (${d.split})<br/>
          Actual: $${d.actual_sales_k.toFixed(2)}k<br/>
          Predicted: $${d.predicted_sales_k.toFixed(2)}k<br/>
          Residual: ${err >= 0 ? "+" : ""}${err.toFixed(2)}k
        `;
        tooltip.style.left = `${Math.min(60, Math.max(5, (cx / W) * 100))}%`;
        tooltip.style.top = `${Math.max(5, ((cy - 55) / H) * 100)}%`;
      });
      dot.addEventListener("mouseleave", () => {
        tooltip.hidden = true;
      });
      svg.appendChild(dot);
    });
  }

  function monthLabelFromIndex(idx) {
    const baseYear = 2022;
    const totalMonths = idx - 1;
    const year = baseYear + Math.floor(totalMonths / 12);
    const month = (totalMonths % 12) + 1;
    return `${year}-${String(month).padStart(2, "0")}`;
  }

  function updateLabPrediction() {
    const monthIdx = Number(document.getElementById("input-month").value);
    const tv = Number(document.getElementById("input-tv").value);
    const digital = Number(document.getElementById("input-digital").value);
    const discount = Number(document.getElementById("input-discount").value);
    const seasonality = Number(document.getElementById("input-seasonality").value);

    document.getElementById("val-month").textContent = `${monthIdx} (${monthLabelFromIndex(monthIdx)})`;
    document.getElementById("val-tv").textContent = `$${tv.toFixed(1)}k`;
    document.getElementById("val-digital").textContent = `$${digital.toFixed(1)}k`;
    document.getElementById("val-discount").textContent = `${discount.toFixed(1)}%`;
    document.getElementById("val-seasonality").textContent = seasonality.toFixed(2);

    const { intercept, coefficients, residual_std } = data.model;
    const contributions = [
      { key: "intercept", label: "Baseline Intercept", val: intercept },
      { key: "month_index", label: FEATURE_LABELS.month_index, val: coefficients.month_index * monthIdx },
      { key: "tv_ad_spend_k", label: FEATURE_LABELS.tv_ad_spend_k, val: coefficients.tv_ad_spend_k * tv },
      { key: "digital_ad_spend_k", label: FEATURE_LABELS.digital_ad_spend_k, val: coefficients.digital_ad_spend_k * digital },
      { key: "discount_pct", label: FEATURE_LABELS.discount_pct, val: coefficients.discount_pct * discount },
      { key: "seasonality_index", label: FEATURE_LABELS.seasonality_index, val: coefficients.seasonality_index * seasonality },
    ];

    const total = contributions.reduce((acc, item) => acc + item.val, 0);
    const margin = 1.96 * residual_std;
    const adSpend = tv + digital;
    const roas = adSpend > 0 ? total / adSpend : 0;

    document.getElementById("lab-prediction").textContent = `$${total.toFixed(2)}k`;
    document.getElementById("lab-interval").textContent = `$${(total - margin).toFixed(2)}k – $${(total + margin).toFixed(2)}k`;
    document.getElementById("lab-ad-spend").textContent = `$${adSpend.toFixed(1)}k`;
    document.getElementById("lab-roas").textContent = `${roas.toFixed(2)}×`;
    document.getElementById("lab-cli").textContent =
      `predict.py --month-index ${monthIdx} --tv ${tv} --digital ${digital} --discount ${discount} --seasonality ${seasonality}`;

    const maxContrib = Math.max(...contributions.map((c) => Math.abs(c.val)), 1);
    document.getElementById("lab-breakdown").innerHTML = contributions
      .map((item) => {
        const widthPct = Math.max(6, (Math.abs(item.val) / maxContrib) * 100);
        return `
          <div class="contrib-item">
            <span class="coef-name">${item.label}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${widthPct.toFixed(1)}%"></div></div>
            <span class="coef-val">+$${item.val.toFixed(2)}k</span>
          </div>
        `;
      })
      .join("");
  }

  function setupInteractions() {
    // Chart range buttons
    document.querySelectorAll(".chart-controls .chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".chart-controls .chip").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentRange = btn.dataset.range || "all";
        renderTimelineChart();
      });
    });

    // Forecast lab sliders
    ["input-month", "input-tv", "input-digital", "input-discount", "input-seasonality"].forEach((id) => {
      document.getElementById(id).addEventListener("input", updateLabPrediction);
    });

    // Presets
    const PRESETS = {
      baseline: { month: 61, tv: 32, digital: 31, discount: 10, seasonality: 1.05 },
      holiday: { month: 72, tv: 44, digital: 46, discount: 18, seasonality: 1.21 },
      digital: { month: 64, tv: 24, digital: 52, discount: 12, seasonality: 0.96 },
    };
    document.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = PRESETS[btn.dataset.preset];
        if (!p) return;
        document.getElementById("input-month").value = p.month;
        document.getElementById("input-tv").value = p.tv;
        document.getElementById("input-digital").value = p.digital;
        document.getElementById("input-discount").value = p.discount;
        document.getElementById("input-seasonality").value = p.seasonality;
        updateLabPrediction();
      });
    });

    // Code explorer tabs
    const codeDisplay = document.getElementById("code-display");
    let activeTab = "train";
    codeDisplay.textContent = CODE_SNIPPETS[activeTab];

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activeTab = btn.dataset.tab || "train";
        codeDisplay.textContent = CODE_SNIPPETS[activeTab];
      });
    });

    document.getElementById("copy-code-btn").addEventListener("click", async () => {
      const btn = document.getElementById("copy-code-btn");
      try {
        await navigator.clipboard.writeText(CODE_SNIPPETS[activeTab]);
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = "Copy Snippet";
        }, 1600);
      } catch {
        btn.textContent = "Copy manually";
      }
    });

    // Theme toggle
    document.getElementById("theme-toggle").addEventListener("click", () => {
      const root = document.documentElement;
      const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      document.querySelector(".theme-icon").textContent = next === "dark" ? "☀" : "☾";
      renderTimelineChart();
      renderScatterChart();
    });

    // Contact form
    document.getElementById("contact-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("contact-name").value.trim();
      const email = document.getElementById("contact-email").value.trim();
      const msg = document.getElementById("contact-msg").value.trim();
      const status = document.getElementById("contact-status");
      const subject = encodeURIComponent(`Portfolio Inquiry from ${name}`);
      const body = encodeURIComponent(`From: ${name} (${email})\n\n${msg}`);
      status.textContent = "Opening email draft in your mail client...";
      window.location.href = `mailto:vansh.berwal@example.com?subject=${subject}&body=${body}`;
    });
  }

  hydrateSummary();
  renderTimelineChart();
  renderScatterChart();
  updateLabPrediction();
  setupInteractions();
})();
