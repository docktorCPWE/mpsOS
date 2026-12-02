/**
 * Parses a Target Sq Footage string entered by staff during job intake.
 * Supports:
 * - Single numeric values: "2500", "2,500" -> { sqFt: 2500 }
 * - Ranges: "2300-2500", "2,300 - 2,500", "2300–2500", "2300 to 2500" -> { sqFt: 2400, sqFtGoal: "2300-2500" }
 * - "N/A", "n/a", "NA", "None", or empty -> { sqFt: 0, sqFtGoal: "N/A" }
 * - Custom text (e.g. "TBD", "Commercial remodel") -> { sqFt: firstNumberOrZero, sqFtGoal: trimmed }
 */
export function parseTargetSqFtInput(input: string): { sqFt: number; sqFtGoal?: string } {
  const trimmed = (input || '').trim();
  if (!trimmed || /^(n\s*\/?\s*a|none)$/i.test(trimmed)) {
    return { sqFt: 0, sqFtGoal: 'N/A' };
  }

  // Exact single number (with optional commas or decimal)
  const singleNumMatch = trimmed.match(/^(\d[\d,]*(?:\.\d+)?)$/);
  if (singleNumMatch) {
    const parsed = Math.round(Number(singleNumMatch[1].replace(/,/g, '')));
    return { sqFt: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0 };
  }

  // Range e.g. "2300-2500", "2,300 - 2,500", "2300–2500", "2300 to 2500"
  const rangeMatch = trimmed.match(/^(\d[\d,]*(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d[\d,]*(?:\.\d+)?)$/i);
  if (rangeMatch) {
    const low = Number(rangeMatch[1].replace(/,/g, ''));
    const high = Number(rangeMatch[2].replace(/,/g, ''));
    const midpoint = Number.isFinite(low) && Number.isFinite(high) ? Math.round((low + high) / 2) : 0;
    return { sqFt: midpoint, sqFtGoal: trimmed };
  }

  // Any other custom text (e.g. "TBD", "~2400", "Commercial remodel")
  const anyNumMatch = trimmed.match(/\d[\d,]*(?:\.\d+)?/);
  const fallbackNum = anyNumMatch ? Math.round(Number(anyNumMatch[0].replace(/,/g, ''))) : 0;
  return {
    sqFt: Number.isFinite(fallbackNum) && fallbackNum >= 0 ? fallbackNum : 0,
    sqFtGoal: trimmed
  };
}

/**
 * Formats a job's square footage or target range for display across cards, modals, and tables.
 * Handles ranges ("2300-2500 sq ft"), single numbers ("2,500 sq ft"), and non-numeric values ("N/A", "remodel").
 */
export function formatJobSqFt(
  job: { sq_ft?: number; sq_ft_goal?: string },
  options?: { uppercaseUnit?: boolean }
): string {
  const unit = options?.uppercaseUnit ? 'SQ FT' : 'sq ft';
  const rawGoal = (job.sq_ft_goal || '').trim();
  if (rawGoal) {
    const lower = rawGoal.toLowerCase();
    if (
      lower === 'n/a' ||
      lower === 'na' ||
      lower === 'none' ||
      lower === 'tbd' ||
      lower.includes('remodel') ||
      lower.includes('sq')
    ) {
      return rawGoal;
    }
    return `${rawGoal} ${unit}`;
  }
  if (typeof job.sq_ft === 'number' && job.sq_ft > 0) {
    return `${job.sq_ft.toLocaleString()} ${unit}`;
  }
  return 'N/A';
}
