import type { WorkflowDefinition, WorkflowStep } from '../types';

export type WorkflowCodeTarget =
  | 'playwright-js'
  | 'playwright-ts'
  | 'playwright-py'
  | 'puppeteer'
  | 'selenium-py'
  | 'rosera-json';

function selOf(step: WorkflowStep): string {
  return step.target?.primary || 'body';
}

export function generateWorkflowCode(
  wf: WorkflowDefinition,
  target: WorkflowCodeTarget
): string {
  if (target === 'rosera-json') {
    return JSON.stringify(
      {
        ...wf,
        variables: Object.fromEntries(
          Object.entries(wf.variables).filter(([k]) => !wf.sensitiveVars.includes(k))
        ),
      },
      null,
      2
    );
  }

  const lines: string[] = [];

  if (target === 'playwright-js' || target === 'playwright-ts') {
    const isTs = target === 'playwright-ts';
    lines.push(
      isTs
        ? `import { chromium, expect } from '@playwright/test';`
        : `const { chromium } = require('playwright');`,
      '',
      `async function run() {`,
      `  const browser = await chromium.launch({ headless: false });`,
      `  const page = await browser.newPage();`,
      `  try {`
    );
    for (const s of wf.steps) {
      if (!s.enabled) continue;
      const sel = JSON.stringify(selOf(s));
      const val = JSON.stringify(s.value ?? '');
      if (s.type === 'navigate') lines.push(`    await page.goto(${val});`);
      else if (s.type === 'click') lines.push(`    await page.locator(${sel}).click();`);
      else if (s.type === 'dblclick') lines.push(`    await page.locator(${sel}).dblclick();`);
      else if (s.type === 'rightclick')
        lines.push(`    await page.locator(${sel}).click({ button: 'right' });`);
      else if (s.type === 'hover') lines.push(`    await page.locator(${sel}).hover();`);
      else if (s.type === 'input') lines.push(`    await page.locator(${sel}).fill(${val});`);
      else if (s.type === 'select')
        lines.push(`    await page.locator(${sel}).selectOption(${val});`);
      else if (s.type === 'check')
        lines.push(`    await page.locator(${sel}).setChecked(${s.value !== 'false'});`);
      else if (s.type === 'keypress') lines.push(`    await page.keyboard.press(${val});`);
      else if (s.type === 'scroll')
        lines.push(`    await page.evaluate(() => window.scrollTo(0, ${Number(s.value) || 400}));`);
      else if (s.type === 'wait')
        lines.push(`    await page.waitForTimeout(${s.wait?.timeoutMs || 1000});`);
      else if (s.type === 'extract')
        lines.push(`    const ${s.variableName || 'extracted'} = await page.locator(${sel}).innerText();`);
      else if (s.type === 'assert')
        lines.push(`    // Assertion (${s.assertKind}): expected ${JSON.stringify(s.expected ?? '')}`);
      else lines.push(`    // Rosera-specific action "${s.type}" (${s.name}) — adapt manually`);
    }
    lines.push(`  } finally {`, `    await browser.close();`, `  }`, `}`, '', `run();`);
    return lines.join('\n');
  }

  if (target === 'playwright-py') {
    lines.push(
      `from playwright.sync_api import sync_playwright`,
      '',
      `def run():`,
      `    with sync_playwright() as p:`,
      `        browser = p.chromium.launch(headless=False)`,
      `        page = browser.new_page()`
    );
    for (const s of wf.steps) {
      if (!s.enabled) continue;
      const sel = JSON.stringify(selOf(s));
      const val = JSON.stringify(s.value ?? '');
      if (s.type === 'navigate') lines.push(`        page.goto(${val})`);
      else if (s.type === 'click') lines.push(`        page.locator(${sel}).click()`);
      else if (s.type === 'input') lines.push(`        page.locator(${sel}).fill(${val})`);
      else if (s.type === 'select') lines.push(`        page.locator(${sel}).select_option(${val})`);
      else if (s.type === 'keypress') lines.push(`        page.keyboard.press(${val})`);
      else if (s.type === 'extract')
        lines.push(`        ${s.variableName || 'extracted'} = page.locator(${sel}).inner_text()`);
      else lines.push(`        # Rosera-specific step: ${s.type} (${s.name})`);
    }
    lines.push(`        browser.close()`, '', `run()`);
    return lines.join('\n');
  }

  if (target === 'puppeteer') {
    lines.push(
      `const puppeteer = require('puppeteer');`,
      '',
      `(async () => {`,
      `  const browser = await puppeteer.launch({ headless: false });`,
      `  const page = await browser.newPage();`
    );
    for (const s of wf.steps) {
      if (!s.enabled) continue;
      const sel = JSON.stringify(selOf(s));
      const val = JSON.stringify(s.value ?? '');
      if (s.type === 'navigate') lines.push(`  await page.goto(${val});`);
      else if (s.type === 'click') lines.push(`  await page.click(${sel});`);
      else if (s.type === 'input') lines.push(`  await page.type(${sel}, ${val});`);
      else if (s.type === 'keypress') lines.push(`  await page.keyboard.press(${val});`);
      else lines.push(`  // Rosera-specific step: ${s.type} (${s.name})`);
    }
    lines.push(`  await browser.close();`, `})();`);
    return lines.join('\n');
  }

  // Selenium Python
  lines.push(
    `from selenium import webdriver`,
    `from selenium.webdriver.common.by import By`,
    '',
    `driver = webdriver.Chrome()`,
    `try:`
  );
  for (const s of wf.steps) {
    if (!s.enabled) continue;
    const sel = JSON.stringify(selOf(s));
    const val = JSON.stringify(s.value ?? '');
    if (s.type === 'navigate') lines.push(`    driver.get(${val})`);
    else if (s.type === 'click') lines.push(`    driver.find_element(By.CSS_SELECTOR, ${sel}).click()`);
    else if (s.type === 'input')
      lines.push(`    driver.find_element(By.CSS_SELECTOR, ${sel}).send_keys(${val})`);
    else lines.push(`    # Rosera-specific step: ${s.type} (${s.name})`);
  }
  lines.push(`finally:`, `    driver.quit()`);
  return lines.join('\n');
}
