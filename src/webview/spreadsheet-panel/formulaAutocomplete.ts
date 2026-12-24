/**
 * Formula function metadata for the Flow spreadsheet panel's Formula
 * Reference help modal (the "?" toolbar button).
 *
 * IronCalc's own toolbar already provides live autocomplete/signature-help
 * while typing a formula (@ironcalc/workbook 0.8.3) — this module no longer
 * duplicates that. It only keeps the static function registry used to
 * render the reference modal's category list.
 */

export interface FunctionMetadata {
  signature: string;
  description: string;
  category: string;
}

export const FUNCTION_REGISTRY: Record<string, FunctionMetadata> = {
  // Math & Statistics
  ABS: {
    category: "Math",
    signature: "ABS(value)",
    description: "Absolute value",
  },
  ACOS: {
    category: "Math",
    signature: "ACOS(value)",
    description: "Arccosine in radians",
  },
  ASIN: {
    category: "Math",
    signature: "ASIN(value)",
    description: "Arcsine in radians",
  },
  ATAN: {
    category: "Math",
    signature: "ATAN(value)",
    description: "Arctangent in radians",
  },
  ATAN2: {
    category: "Math",
    signature: "ATAN2(x, y)",
    description: "Arctangent of x/y",
  },
  CEILING: {
    category: "Math",
    signature: "CEILING(n, significance)",
    description: "Round up to nearest multiple",
  },
  COS: {
    category: "Math",
    signature: "COS(angle)",
    description: "Cosine of an angle",
  },
  FLOOR: {
    category: "Math",
    signature: "FLOOR(n, significance)",
    description: "Round down to nearest multiple",
  },
  INT: {
    category: "Math",
    signature: "INT(value)",
    description: "Round down to nearest integer",
  },
  LN: {
    category: "Math",
    signature: "LN(value)",
    description: "Natural logarithm",
  },
  LOG: {
    category: "Math",
    signature: "LOG(value, base)",
    description: "Logarithm to a given base",
  },
  LOG10: {
    category: "Math",
    signature: "LOG10(value)",
    description: "Base-10 logarithm",
  },
  MOD: {
    category: "Math",
    signature: "MOD(dividend, divisor)",
    description: "Remainder after division",
  },
  PI: {
    category: "Math",
    signature: "PI()",
    description: "Value of π (3.14159…)",
  },
  POWER: {
    category: "Math",
    signature: "POWER(base, exponent)",
    description: "Raise to a power",
  },
  PRODUCT: {
    category: "Math",
    signature: "PRODUCT(value1, value2)",
    description: "Multiply all values",
  },
  RAND: {
    category: "Math",
    signature: "RAND()",
    description: "Random number 0–1",
  },
  RANDBETWEEN: {
    category: "Math",
    signature: "RANDBETWEEN(low, high)",
    description: "Random integer between two values",
  },
  ROUND: {
    category: "Math",
    signature: "ROUND(value, digits)",
    description: "Round to N decimal places",
  },
  ROUNDDOWN: {
    category: "Math",
    signature: "ROUNDDOWN(value, digits)",
    description: "Round toward zero",
  },
  ROUNDUP: {
    category: "Math",
    signature: "ROUNDUP(value, digits)",
    description: "Round away from zero",
  },
  SIN: {
    category: "Math",
    signature: "SIN(angle)",
    description: "Sine of an angle",
  },
  SQRT: {
    category: "Math",
    signature: "SQRT(value)",
    description: "Square root",
  },
  SQRTPI: {
    category: "Math",
    signature: "SQRTPI(value)",
    description: "Square root of value × π",
  },
  SUBTOTAL: {
    category: "Math",
    signature: "SUBTOTAL(function_num, range)",
    description: "Aggregate ignoring hidden rows",
  },
  SUM: {
    category: "Math",
    signature: "SUM(value1, value2)",
    description: "Add a range of values",
  },
  SUMIF: {
    category: "Math",
    signature: "SUMIF(range, criterion, sum_range)",
    description: "Sum cells matching a condition",
  },
  SUMIFS: {
    category: "Math",
    signature: "SUMIFS(sum_range, criteria_range1, criterion1)",
    description: "Sum cells matching multiple conditions",
  },
  TAN: {
    category: "Math",
    signature: "TAN(angle)",
    description: "Tangent of an angle",
  },

  // Statistics
  AVERAGE: {
    category: "Statistical",
    signature: "AVERAGE(value1, value2)",
    description: "Mean of a range",
  },
  AVERAGEA: {
    category: "Statistical",
    signature: "AVERAGEA(value1, value2)",
    description: "Mean including text as 0",
  },
  AVERAGEIF: {
    category: "Statistical",
    signature: "AVERAGEIF(range, criterion)",
    description: "Average of cells matching a condition",
  },
  AVERAGEIFS: {
    category: "Statistical",
    signature: "AVERAGEIFS(avg_range, range1, crit1)",
    description: "Average matching multiple conditions",
  },
  COUNT: {
    category: "Statistical",
    signature: "COUNT(value1, value2)",
    description: "Count numeric cells",
  },
  COUNTA: {
    category: "Statistical",
    signature: "COUNTA(value1, value2)",
    description: "Count non-empty cells",
  },
  COUNTBLANK: {
    category: "Statistical",
    signature: "COUNTBLANK(range)",
    description: "Count empty cells",
  },
  COUNTIF: {
    category: "Statistical",
    signature: "COUNTIF(range, criterion)",
    description: "Count cells matching a condition",
  },
  COUNTIFS: {
    category: "Statistical",
    signature: "COUNTIFS(range1, criterion1)",
    description: "Count matching multiple conditions",
  },
  GEOMEAN: {
    category: "Statistical",
    signature: "GEOMEAN(value1, value2)",
    description: "Geometric mean",
  },
  MAX: {
    category: "Statistical",
    signature: "MAX(value1, value2)",
    description: "Largest value in a range",
  },
  MAXIFS: {
    category: "Statistical",
    signature: "MAXIFS(max_range, criteria_range, criterion)",
    description: "Max matching conditions",
  },
  MEDIAN: {
    category: "Statistical",
    signature: "MEDIAN(value1, value2)",
    description: "Middle value of a range",
  },
  MIN: {
    category: "Statistical",
    signature: "MIN(value1, value2)",
    description: "Smallest value in a range",
  },
  MINIFS: {
    category: "Statistical",
    signature: "MINIFS(min_range, criteria_range, criterion)",
    description: "Min matching conditions",
  },
  STDEV: {
    category: "Statistical",
    signature: "STDEV(value1, value2)",
    description: "Standard deviation (sample)",
  },
  STDEVP: {
    category: "Statistical",
    signature: "STDEVP(value1, value2)",
    description: "Standard deviation (population)",
  },
  VAR: {
    category: "Statistical",
    signature: "VAR(value1, value2)",
    description: "Variance (sample)",
  },
  VARP: {
    category: "Statistical",
    signature: "VARP(value1, value2)",
    description: "Variance (population)",
  },

  // Logic
  AND: {
    category: "Logical",
    signature: "AND(value1, value2)",
    description: "True if all arguments are true",
  },
  FALSE: {
    category: "Logical",
    signature: "FALSE()",
    description: "Logical false value",
  },
  IF: {
    category: "Logical",
    signature: "IF(test, value_if_true, value_if_false)",
    description: "Conditional value",
  },
  IFERROR: {
    category: "Logical",
    signature: "IFERROR(value, fallback)",
    description: "Fallback if formula errors",
  },
  IFNA: {
    category: "Logical",
    signature: "IFNA(value, fallback)",
    description: "Fallback if #N/A error",
  },
  IFS: {
    category: "Logical",
    signature: "IFS(test1, value1, test2, value2)",
    description: "Multiple conditions, first match wins",
  },
  NOT: {
    category: "Logical",
    signature: "NOT(value)",
    description: "Reverse a boolean",
  },
  OR: {
    category: "Logical",
    signature: "OR(value1, value2)",
    description: "True if any argument is true",
  },
  SWITCH: {
    category: "Logical",
    signature: "SWITCH(value, case1, result1)",
    description: "Match value to result",
  },
  TRUE: {
    category: "Logical",
    signature: "TRUE()",
    description: "Logical true value",
  },
  XOR: {
    category: "Logical",
    signature: "XOR(value1, value2)",
    description: "True if odd number of args are true",
  },

  // Information
  ISBLANK: {
    category: "Information",
    signature: "ISBLANK(cell)",
    description: "True if cell is empty",
  },
  ISERR: {
    category: "Information",
    signature: "ISERR(value)",
    description: "True if value is an error (not #N/A)",
  },
  ISERROR: {
    category: "Information",
    signature: "ISERROR(value)",
    description: "True if value is any error",
  },
  ISEVEN: {
    category: "Information",
    signature: "ISEVEN(value)",
    description: "True if value is even",
  },
  ISFORMULA: {
    category: "Information",
    signature: "ISFORMULA(cell)",
    description: "True if cell contains a formula",
  },
  ISLOGICAL: {
    category: "Information",
    signature: "ISLOGICAL(value)",
    description: "True if value is boolean",
  },
  ISNA: {
    category: "Information",
    signature: "ISNA(value)",
    description: "True if value is #N/A",
  },
  ISNONTEXT: {
    category: "Information",
    signature: "ISNONTEXT(value)",
    description: "True if value is not text",
  },
  ISNUMBER: {
    category: "Information",
    signature: "ISNUMBER(value)",
    description: "True if value is numeric",
  },
  ISODD: {
    category: "Information",
    signature: "ISODD(value)",
    description: "True if value is odd",
  },
  ISREF: {
    category: "Information",
    signature: "ISREF(value)",
    description: "True if value is a reference",
  },
  ISTEXT: {
    category: "Information",
    signature: "ISTEXT(value)",
    description: "True if value is text",
  },
  NA: {
    category: "Information",
    signature: "NA()",
    description: "Returns #N/A error",
  },
  TYPE: {
    category: "Information",
    signature: "TYPE(value)",
    description: "Numeric code for value type",
  },

  // Text
  CONCAT: {
    category: "Text",
    signature: "CONCAT(text1, text2)",
    description: "Join text values",
  },
  CONCATENATE: {
    category: "Text",
    signature: "CONCATENATE(text1, text2)",
    description: "Join text values (legacy)",
  },
  EXACT: {
    category: "Text",
    signature: "EXACT(text1, text2)",
    description: "Case-sensitive text comparison",
  },
  FIND: {
    category: "Text",
    signature: "FIND(find_text, within_text)",
    description: "Position of substring (case-sensitive)",
  },
  LEFT: {
    category: "Text",
    signature: "LEFT(text, count)",
    description: "First N characters",
  },
  LEN: {
    category: "Text",
    signature: "LEN(text)",
    description: "Character count",
  },
  LOWER: {
    category: "Text",
    signature: "LOWER(text)",
    description: "Convert to lowercase",
  },
  MID: {
    category: "Text",
    signature: "MID(text, start, count)",
    description: "Extract N chars from position",
  },
  REPT: {
    category: "Text",
    signature: "REPT(text, n)",
    description: "Repeat text N times",
  },
  RIGHT: {
    category: "Text",
    signature: "RIGHT(text, count)",
    description: "Last N characters",
  },
  SEARCH: {
    category: "Text",
    signature: "SEARCH(find_text, within_text)",
    description: "Position of substring (case-insensitive)",
  },
  SUBSTITUTE: {
    category: "Text",
    signature: "SUBSTITUTE(text, old, new)",
    description: "Replace all occurrences",
  },
  TEXT: {
    category: "Text",
    signature: "TEXT(value, format)",
    description: "Format number as text",
  },
  TEXTJOIN: {
    category: "Text",
    signature: "TEXTJOIN(delimiter, ignore_empty, text1)",
    description: "Join with delimiter",
  },
  TRIM: {
    category: "Text",
    signature: "TRIM(text)",
    description: "Remove extra whitespace",
  },
  UNICODE: {
    category: "Text",
    signature: "UNICODE(text)",
    description: "Unicode code of first character",
  },
  UPPER: {
    category: "Text",
    signature: "UPPER(text)",
    description: "Convert to UPPERCASE",
  },
  VALUE: {
    category: "Text",
    signature: "VALUE(text)",
    description: "Convert text to number",
  },

  // Lookup
  CHOOSE: {
    category: "Lookup",
    signature: "CHOOSE(index, value1, value2)",
    description: "Select from a list by index",
  },
  COLUMN: {
    category: "Lookup",
    signature: "COLUMN(reference)",
    description: "Column number of a reference",
  },
  COLUMNS: {
    category: "Lookup",
    signature: "COLUMNS(range)",
    description: "Number of columns in range",
  },
  HLOOKUP: {
    category: "Lookup",
    signature: "HLOOKUP(value, range, row, exact)",
    description: "Horizontal lookup by value",
  },
  INDEX: {
    category: "Lookup",
    signature: "INDEX(range, row, column)",
    description: "Value at row/column position",
  },
  INDIRECT: {
    category: "Lookup",
    signature: "INDIRECT(ref_text)",
    description: "Reference from a text string",
  },
  LOOKUP: {
    category: "Lookup",
    signature: "LOOKUP(value, lookup_range, result_range)",
    description: "Find value in range",
  },
  MATCH: {
    category: "Lookup",
    signature: "MATCH(value, range, match_type)",
    description: "Position of value in range",
  },
  OFFSET: {
    category: "Lookup",
    signature: "OFFSET(reference, rows, cols)",
    description: "Shift a reference",
  },
  ROW: {
    category: "Lookup",
    signature: "ROW(reference)",
    description: "Row number of a reference",
  },
  ROWS: {
    category: "Lookup",
    signature: "ROWS(range)",
    description: "Number of rows in range",
  },
  VLOOKUP: {
    category: "Lookup",
    signature: "VLOOKUP(value, range, column, exact)",
    description: "Vertical lookup by value",
  },
  XLOOKUP: {
    category: "Lookup",
    signature: "XLOOKUP(value, lookup_range, return_range)",
    description: "Modern flexible lookup",
  },

  // Date & Time
  DATE: {
    category: "Date & Time",
    signature: "DATE(year, month, day)",
    description: "Build a date from parts",
  },
  DAY: {
    category: "Date & Time",
    signature: "DAY(date)",
    description: "Extract day of month",
  },
  EDATE: {
    category: "Date & Time",
    signature: "EDATE(date, months)",
    description: "Date N months away",
  },
  EOMONTH: {
    category: "Date & Time",
    signature: "EOMONTH(date, months)",
    description: "Last day of month N months away",
  },
  MONTH: {
    category: "Date & Time",
    signature: "MONTH(date)",
    description: "Extract month (1–12)",
  },
  NOW: {
    category: "Date & Time",
    signature: "NOW()",
    description: "Current date and time",
  },
  TODAY: {
    category: "Date & Time",
    signature: "TODAY()",
    description: "Today's date",
  },
  WEEKDAY: {
    category: "Date & Time",
    signature: "WEEKDAY(date, return_type)",
    description: "Day of week",
  },
  YEAR: {
    category: "Date & Time",
    signature: "YEAR(date)",
    description: "Extract year from date",
  },
  DATEDIF: {
    category: "Date & Time",
    signature: "DATEDIF(start, end, unit)",
    description: "Difference in days/months/years",
  },

  // Financial
  FV: {
    category: "Financial",
    signature: "FV(rate, nper, pmt)",
    description: "Future value of investment",
  },
  IRR: {
    category: "Financial",
    signature: "IRR(values)",
    description: "Internal rate of return",
  },
  NPV: {
    category: "Financial",
    signature: "NPV(rate, value1, value2)",
    description: "Net present value",
  },
  PMT: {
    category: "Financial",
    signature: "PMT(rate, nper, pv)",
    description: "Periodic payment for a loan",
  },
  PV: {
    category: "Financial",
    signature: "PV(rate, nper, pmt)",
    description: "Present value",
  },
  RATE: {
    category: "Financial",
    signature: "RATE(nper, pmt, pv)",
    description: "Interest rate per period",
  },
};
