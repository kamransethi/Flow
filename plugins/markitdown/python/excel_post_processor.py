"""Post-processing for Markdown generated from Excel spreadsheets."""
import re


UNNAMED_HEADER = re.compile(r"^Unnamed:\s*\d+$")


def _split_table_row(line):
    """Split a generated Markdown table row into cells."""
    stripped = line.strip()
    if not (stripped.startswith("|") and stripped.endswith("|")):
        return None
    return [cell.strip() for cell in stripped[1:-1].split("|")]


def _is_table_separator(line):
    cells = _split_table_row(line)
    return cells is not None and bool(cells) and all(
        re.fullmatch(r":?-{3,}:?", cell) is not None for cell in cells
    )


def _format_table_row(cells):
    return "| " + " | ".join(cells) + " |"


def _is_blank_cell(cell):
    return cell.strip() in ("", "NaN")


def _is_blank_header_cell(cell):
    return _is_blank_cell(cell) or UNNAMED_HEADER.fullmatch(cell) is not None


def _delete_blank_rows_and_columns(header, rows):
    """Remove fully blank rows and columns and return the kept column indexes."""
    all_rows = [header] + rows
    width = max((len(row) for row in all_rows), default=0)
    if not width:
        return header, rows, []

    normalized = [row + [""] * (width - len(row)) for row in all_rows]
    data_rows = [
        row for row in normalized[1:]
        if not all(_is_blank_cell(cell) for cell in row)
    ]
    normalized = [normalized[0]] + data_rows

    non_blank_columns = [
        column for column in range(width)
        if not _is_blank_header_cell(normalized[0][column])
        or any(not _is_blank_cell(row[column]) for row in normalized[1:])
    ]
    if not non_blank_columns:
        non_blank_columns = [0]

    normalized = [
        [row[column] for column in non_blank_columns]
        for row in normalized
    ]
    return normalized[0], normalized[1:], non_blank_columns


def clean_excel_markdown(text, delete_blank_rows_columns=False, clean_cells=True):
    """Clean Pandas-generated Excel tables without changing non-table text."""
    lines = text.splitlines()
    output = []
    index = 0

    while index < len(lines):
        header = _split_table_row(lines[index])
        if header is None or index + 1 >= len(lines) or not _is_table_separator(lines[index + 1]):
            output.append(lines[index])
            index += 1
            continue

        separator = lines[index + 1].strip()
        rows = []
        row_index = index + 2
        while row_index < len(lines):
            row = _split_table_row(lines[row_index])
            if row is None:
                break
            rows.append(row)
            row_index += 1

        unnamed_header = bool(header) and all(UNNAMED_HEADER.fullmatch(cell) for cell in header)
        if clean_cells and unnamed_header and rows:
            header = rows.pop(0)

        kept_columns = list(range(max((len(header), *(len(row) for row in rows)), default=0)))
        if delete_blank_rows_columns:
            header, rows, kept_columns = _delete_blank_rows_and_columns(header, rows)

        # The separator is a table row too.  It must have exactly the same
        # columns as the reconstructed header and data rows; leaving the old
        # separator in place produces malformed Markdown tables after column
        # deletion.
        separator_cells = _split_table_row(separator) or []
        separator_cells += ["---"] * (max(kept_columns, default=-1) + 1 - len(separator_cells))
        separator = _format_table_row([
            separator_cells[column] for column in kept_columns
            if column < len(separator_cells)
        ])

        output.append(_format_table_row([
            "" if clean_cells and cell.strip() == "NaN" else cell
            for cell in header
        ]))
        output.append(separator)
        output.extend(
            _format_table_row([
                "" if clean_cells and cell.strip() == "NaN" else cell
                for cell in row
            ])
            for row in rows
        )
        index = row_index

    return "\n".join(output)
