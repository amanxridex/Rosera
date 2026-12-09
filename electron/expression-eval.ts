export interface ExpressionContext {
  nodes: Record<string, { output?: unknown }>;
  variables: Record<string, unknown>;
  workflow: { id: string; name: string; started_at: string };
}

function getByPath(root: unknown, parts: string[]): unknown {
  let cur: unknown = root;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(part);
      cur = Number.isInteger(idx) ? cur[idx] : undefined;
    } else if (typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

export function resolveExpressionToken(token: string, ctx: ExpressionContext): unknown {
  const trimmed = token.trim();
  const parts = trimmed.split('.').filter(Boolean);
  if (parts.length === 0) return undefined;
  if (parts[0] === 'nodes' && parts.length >= 2) {
    const nodeEntry = ctx.nodes[parts[1]];
    if (!nodeEntry) return undefined;
    if (parts.length === 2) return nodeEntry.output;
    if (parts[2] === 'output') return getByPath(nodeEntry.output, parts.slice(3));
    return getByPath(nodeEntry, parts.slice(2));
  }
  if (parts[0] === 'variables') {
    return getByPath(ctx.variables, parts.slice(1));
  }
  if (parts[0] === 'workflow') {
    return getByPath(ctx.workflow, parts.slice(1));
  }
  return getByPath(ctx.variables, parts);
}

export function interpolateTemplateString(input: string, ctx: ExpressionContext): string {
  return input.replace(/\{\{([^}]+)\}\}/g, (_m, expr) => {
    const val = resolveExpressionToken(String(expr), ctx);
    if (val === undefined || val === null) return '';
    return typeof val === 'object' ? JSON.stringify(val) : String(val);
  });
}

export function evaluateConditionSafe(expr: string, ctx: ExpressionContext): boolean {
  const interpolated = interpolateTemplateString(expr, ctx).trim();
  if (!interpolated || interpolated === 'false' || interpolated === '0') return false;
  if (interpolated === 'true' || interpolated === '1') return true;

  const ops = ['==', '!=', '>=', '<=', '>', '<', ' contains '] as const;
  for (const op of ops) {
    const idx = interpolated.indexOf(op);
    if (idx !== -1) {
      const left = interpolated.slice(0, idx).trim().replace(/^['"]|['"]$/g, '');
      const right = interpolated.slice(idx + op.length).trim().replace(/^['"]|['"]$/g, '');
      const ln = Number(left);
      const rn = Number(right);
      const bothNum = left !== '' && right !== '' && !Number.isNaN(ln) && !Number.isNaN(rn);
      if (op === '==') return left === right;
      if (op === '!=') return left !== right;
      if (op === '>') return bothNum ? ln > rn : left > right;
      if (op === '<') return bothNum ? ln < rn : left < right;
      if (op === '>=') return bothNum ? ln >= rn : left >= right;
      if (op === '<=') return bothNum ? ln <= rn : left <= right;
      if (op === ' contains ') return left.toLowerCase().includes(right.toLowerCase());
    }
  }
  return Boolean(interpolated);
}
