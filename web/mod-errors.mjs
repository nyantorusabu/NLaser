// Shared error types for the chart-local Mod pipeline. Messages are written
// for the editor's status line; names stay stable for programmatic checks.
export class ModError extends Error {
  constructor(message) {
    super(message);
    this.name = new.target.name;
  }
}

export class ModSyntaxError extends ModError {
  constructor(message, line, column) {
    super(line ? `${message} (${line}:${column})` : message);
    this.line = line;
    this.column = column;
  }
}

export class ModUnsupportedError extends ModError {}
export class ModSecurityError extends ModError {}
export class ModSandboxError extends ModError {}
export class ModBudgetError extends ModError {}
