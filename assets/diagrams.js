// Only loaded on Markdown pages containing a Mermaid fence.
(async () => {
  const blocks = document.querySelectorAll('figure[data-kind="mermaid"]');
  window.mermaid?.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "base",
    themeVariables: {
      fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
      primaryColor: "#eaf2ff",
      primaryTextColor: "#183c73",
      primaryBorderColor: "#5788d6",
      secondaryColor: "#e8f5ff",
      lineColor: "#55769e",
      edgeLabelBackground: "#ffffff"
    },
    flowchart: { htmlLabels: false, useMaxWidth: true, rankSpacing: 36, nodeSpacing: 28 }
  });
  for (const [i,figure] of blocks.entries()) {
    const chart = figure.querySelector(".chart");
    try {
      const code = figure.querySelector(".figure-copy").dataset.source;
      const {svg} = await window.mermaid.render("mermaid-" + i, code);
      chart.innerHTML = svg;
    } catch (err) {
      chart.textContent = "Mermaid 图形未能渲染。";
      chart.classList.add("diagram-error");
      console.error("Mermaid",err);
    }
  }
})();
