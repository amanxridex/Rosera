import type { VisualWorkflowDefinition } from '../types';

export type VisualCodeLang = 'rosera_js' | 'rosera_ts' | 'python' | 'playwright_js' | 'rosera_json';

export function generateVisualWorkflowCode(
  wf: VisualWorkflowDefinition,
  lang: VisualCodeLang
): string {
  if (lang === 'rosera_json') {
    return JSON.stringify(wf, null, 2);
  }

  if (lang === 'rosera_js' || lang === 'rosera_ts') {
    const isTs = lang === 'rosera_ts';
    return `${isTs ? '// Rosera TypeScript Workflow Runner\n' : '// Rosera JavaScript Workflow Runner\n'}async function runWorkflow() {
  const workflow = await window.rosera.workflows.get(${JSON.stringify(wf.name)});
  if (!workflow) throw new Error("Workflow not found");
  const execution = await workflow.run(${JSON.stringify(wf.variables, null, 2)});
  const result = await execution.result();
  console.log("Status:", result.status);
  console.table(result.outputs);
}
runWorkflow();
`;
  }

  if (lang === 'python') {
    return `import json, urllib.request

# Trigger or inspect Rosera Visual Workflow "${wf.name}" via local MCP/Webhook
payload = json.dumps(${JSON.stringify({ method: 'POST', workflowId: wf.id, variables: wf.variables })}).encode("utf-8")
req = urllib.request.Request("http://127.0.0.1:8765/webhook/${wf.id}", data=payload, headers={"Content-Type": "application/json"})
with urllib.request.urlopen(req) as resp:
    print(json.loads(resp.read().decode("utf-8")))
`;
  }

  // Playwright JS
  const lines: string[] = [
    `const { chromium } = require('playwright');`,
    `// Note: Rosera-specific AI/DB/Container nodes are annotated as comments.`,
    `(async () => {`,
    `  const browser = await chromium.launch({ headless: false });`,
    `  const page = await browser.newPage();`,
  ];
  for (const n of wf.nodes) {
    if (n.type === 'browser_navigate' || n.type === 'browser_open_tab') {
      lines.push(`  await page.goto(${JSON.stringify(String(n.config.url || 'https://example.com'))});`);
    } else if (n.type === 'browser_click') {
      lines.push(`  await page.click(${JSON.stringify(String(n.config.selector || 'button'))});`);
    } else if (n.type === 'browser_fill') {
      lines.push(`  await page.fill(${JSON.stringify(String(n.config.selector || 'input'))}, ${JSON.stringify(String(n.config.value || ''))});`);
    } else if (n.type === 'browser_wait') {
      lines.push(`  await page.waitForSelector(${JSON.stringify(String(n.config.selector || 'body'))});`);
    } else if (n.type === 'logic_delay') {
      lines.push(`  await page.waitForTimeout(${Number(n.config.ms || 500)});`);
    } else {
      lines.push(`  // [Rosera Node: ${n.label} (${n.type})]`);
    }
  }
  lines.push(`  await browser.close();`, `})();`);
  return lines.join('\n');
}
