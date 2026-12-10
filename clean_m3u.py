#!/usr/bin/env python3
"""
Script interactivo para limpiar campos/atributos de un archivo .m3u / .m3u8.
Detecta todos los atributos y directivas presentes en el archivo, pregunta
cuáles eliminar y guarda el resultado con el sufijo `_clean`.
"""

from __future__ import annotations

import os
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Dict, List, Set, Tuple

ATTR_PATTERN = re.compile(
    r'([A-Za-z0-9_.-]+)\s*=\s*("(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|[^\s]+)'
)
EXTINF_PREFIX_PATTERN = re.compile(r"^(#EXTINF:\s*[^\s,]*)")
EXTM3U_PREFIX_PATTERN = re.compile(r"^(#EXTM3U)")
EXTRA_DIRECTIVE_PATTERN = re.compile(r"^(#(?:EXTGRP|EXTVLCOPT|KODIPROP)):")


def clean_input_path(raw: str) -> Path:
    """Limpia rutas pegadas o arrastradas a la terminal (comillas y espacios escapados)."""
    s = raw.strip()
    if (s.startswith('"') and s.endswith('"')) or (s.startswith("'") and s.endswith("'")):
        s = s[1:-1]
    else:
        # En macOS/Linux al arrastrar archivos a la terminal se escapan espacios y caracteres
        s = re.sub(r"\\([ ()'\"&\[\]])", r"\1", s)
    return Path(os.path.expanduser(s)).resolve()


def split_extinf_line(line: str) -> Tuple[str, str, str]:
    """
    Separa una línea #EXTINF en:
      - prefix: '#EXTINF:-1' (u otra duración)
      - attrs_str: cadena con los atributos
      - rest_with_comma: ',Nombre del canal' (incluyendo la coma) o '' si no hay coma
    Respeta comas dentro de valores entrecomillados.
    """
    in_quote: str | None = None
    escaped = False
    comma_idx = -1

    for i, ch in enumerate(line):
        if escaped:
            escaped = False
            continue
        if ch == "\\" and in_quote is not None:
            escaped = True
            continue
        if in_quote is None:
            if ch in ('"', "'"):
                in_quote = ch
            elif ch == ",":
                comma_idx = i
                break
        else:
            if ch == in_quote:
                in_quote = None

    if comma_idx == -1:
        before_comma = line
        rest_with_comma = ""
    else:
        before_comma = line[:comma_idx]
        rest_with_comma = line[comma_idx:]

    prefix_match = EXTINF_PREFIX_PATTERN.match(before_comma)
    if not prefix_match:
        return before_comma, "", rest_with_comma

    prefix = prefix_match.group(1)
    attrs_str = before_comma[len(prefix) :]
    return prefix, attrs_str, rest_with_comma


def remove_attrs_from_str(attrs_str: str, remove_set: Set[str]) -> Tuple[str, int]:
    """Elimina de attrs_str todos los atributos cuyo nombre esté en remove_set."""
    removed_count = 0
    parts: List[str] = []
    last_end = 0

    for m in ATTR_PATTERN.finditer(attrs_str):
        key = m.group(1)
        if key in remove_set:
            before = attrs_str[last_end : m.start()]
            parts.append(before.rstrip(" \t"))
            removed_count += 1
        else:
            parts.append(attrs_str[last_end : m.end()])
        last_end = m.end()

    parts.append(attrs_str[last_end:])
    result = "".join(parts).strip(" \t")
    return result, removed_count


def read_file_lines(path: Path) -> Tuple[List[str], str]:
    """Lee el archivo conservando saltos de línea, intentando UTF-8 con/sin BOM y fallback latin-1."""
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            with path.open("r", encoding=encoding, newline="") as f:
                return f.readlines(), encoding
        except UnicodeDecodeError:
            continue
    raise ValueError(f"No se pudo decodificar el archivo: {path}")


def scan_m3u_fields(
    lines: List[str],
) -> Tuple[Counter[str], Counter[str], Counter[str]]:
    """
    Escanea el archivo M3U y devuelve contadores de:
      - extinf_attrs: atributos dentro de líneas #EXTINF
      - extm3u_attrs: atributos dentro de la cabecera #EXTM3U
      - extra_directives: líneas de directivas como #EXTGRP, #EXTVLCOPT, #KODIPROP
    """
    extinf_attrs: Counter[str] = Counter()
    extm3u_attrs: Counter[str] = Counter()
    extra_directives: Counter[str] = Counter()

    for raw_line in lines:
        line = raw_line.rstrip("\r\n")
        stripped = line.lstrip()

        if stripped.startswith("#EXTINF:"):
            _, attrs_str, _ = split_extinf_line(stripped)
            for m in ATTR_PATTERN.finditer(attrs_str):
                extinf_attrs[m.group(1)] += 1
        elif stripped.startswith("#EXTM3U"):
            rest = stripped[len("#EXTM3U") :]
            for m in ATTR_PATTERN.finditer(rest):
                extm3u_attrs[m.group(1)] += 1
        else:
            dir_match = EXTRA_DIRECTIVE_PATTERN.match(stripped)
            if dir_match:
                extra_directives[dir_match.group(1)] += 1

    return extinf_attrs, extm3u_attrs, extra_directives


def parse_selection(
    raw_selection: str, options: List[Tuple[str, str, int]]
) -> List[Tuple[str, str, int]]:
    """
    Interpreta la selección del usuario:
      - 'todos' / 'all'
      - Números: '1, 3, 5' o '1 3 5'
      - Rangos: '2-5'
      - Nombres de campo: 'tvg-logo, group-title'
    """
    text = raw_selection.strip()
    if not text:
        return []

    if text.lower() in ("todos", "all", "*"):
        return list(options)

    selected_indices: Set[int] = set()
    by_name: Dict[str, List[int]] = {}
    for idx, (_, name, _) in enumerate(options, start=1):
        by_name.setdefault(name.lower(), []).append(idx)

    tokens = [t for t in re.split(r"[\s,]+", text) if t]
    invalid: List[str] = []

    for token in tokens:
        if re.fullmatch(r"\d+-\d+", token):
            start_s, end_s = token.split("-", 1)
            start, end = int(start_s), int(end_s)
            if start > end:
                start, end = end, start
            if start < 1 or end > len(options):
                invalid.append(token)
            else:
                selected_indices.update(range(start, end + 1))
        elif token.isdigit():
            num = int(token)
            if 1 <= num <= len(options):
                selected_indices.add(num)
            else:
                invalid.append(token)
        elif token.lower() in by_name:
            selected_indices.update(by_name[token.lower()])
        else:
            invalid.append(token)

    if invalid:
        raise ValueError(f"Opciones no válidas: {', '.join(invalid)}")

    return [options[i - 1] for i in sorted(selected_indices)]


def build_output_path(input_path: Path) -> Path:
    """Devuelve la ruta de salida añadiendo el sufijo '_clean' antes de la extensión."""
    return input_path.with_name(f"{input_path.stem}_clean{input_path.suffix}")


def clean_m3u_lines(
    lines: List[str],
    remove_extinf_attrs: Set[str],
    remove_extm3u_attrs: Set[str],
    remove_directives: Set[str],
) -> Tuple[List[str], int, int]:
    """
    Aplica la limpieza sobre las líneas del archivo.
    Devuelve (nuevas_lineas, total_atributos_eliminados, total_lineas_eliminadas).
    """
    cleaned_lines: List[str] = []
    removed_attrs_total = 0
    removed_lines_total = 0

    for raw_line in lines:
        # Preservar el salto de línea original (\r\n o \n o ninguno)
        if raw_line.endswith("\r\n"):
            eol = "\r\n"
            line = raw_line[:-2]
        elif raw_line.endswith("\n"):
            eol = "\n"
            line = raw_line[:-1]
        else:
            eol = ""
            line = raw_line

        stripped = line.lstrip()
        leading_ws = line[: len(line) - len(stripped)]

        if stripped.startswith("#EXTINF:") and remove_extinf_attrs:
            prefix, attrs_str, rest_with_comma = split_extinf_line(stripped)
            new_attrs, count = remove_attrs_from_str(attrs_str, remove_extinf_attrs)
            removed_attrs_total += count
            if new_attrs:
                new_line = f"{leading_ws}{prefix} {new_attrs}{rest_with_comma}{eol}"
            else:
                new_line = f"{leading_ws}{prefix}{rest_with_comma}{eol}"
            cleaned_lines.append(new_line)
        elif stripped.startswith("#EXTM3U") and remove_extm3u_attrs:
            prefix = "#EXTM3U"
            attrs_str = stripped[len(prefix) :]
            new_attrs, count = remove_attrs_from_str(attrs_str, remove_extm3u_attrs)
            removed_attrs_total += count
            if new_attrs:
                new_line = f"{leading_ws}{prefix} {new_attrs}{eol}"
            else:
                new_line = f"{leading_ws}{prefix}{eol}"
            cleaned_lines.append(new_line)
        else:
            dir_match = EXTRA_DIRECTIVE_PATTERN.match(stripped)
            if dir_match and dir_match.group(1) in remove_directives:
                removed_lines_total += 1
                continue
            cleaned_lines.append(raw_line)

    return cleaned_lines, removed_attrs_total, removed_lines_total


def prompt_file_path() -> Path:
    """Obtiene la ruta del archivo .m3u desde argv o preguntando al usuario."""
    if len(sys.argv) > 1:
        candidate = clean_input_path(" ".join(sys.argv[1:]))
        if candidate.is_file():
            return candidate
        print(f"Error: No se encontró el archivo: {candidate}")

    while True:
        try:
            raw = input("Introduce la ruta del archivo .m3u (puedes arrastrarlo aquí): ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nOperación cancelada.")
            sys.exit(0)

        if not raw:
            print("Por favor, introduce una ruta válida.")
            continue

        path = clean_input_path(raw)
        if not path.exists():
            print(f"No existe el archivo: {path}")
            continue
        if not path.is_file():
            print(f"La ruta no es un archivo: {path}")
            continue
        return path


def main() -> None:
    print("=== Limpiador de campos M3U ===\n")
    input_path = prompt_file_path()

    print(f"\nAnalizando: {input_path}")
    lines, encoding = read_file_lines(input_path)

    extinf_attrs, extm3u_attrs, extra_directives = scan_m3u_fields(lines)

    # Construir lista unificada de opciones: (categoria, nombre, conteo)
    options: List[Tuple[str, str, int]] = []
    for name, count in extinf_attrs.most_common():
        options.append(("extinf", name, count))
    for name, count in extm3u_attrs.most_common():
        options.append(("extm3u", name, count))
    for name, count in extra_directives.most_common():
        options.append(("directive", name, count))

    if not options:
        print("No se encontraron campos ni directivas opcionales que eliminar en este archivo.")
        return

    print(f"\nCampos encontrados ({len(options)} en total):\n")
    labels = {
        "extinf": "atributo #EXTINF",
        "extm3u": "atributo #EXTM3U",
        "directive": "línea directiva",
    }
    for idx, (kind, name, count) in enumerate(options, start=1):
        print(f"  {idx:>2}. {name:<25} ({count} apariciones) [{labels[kind]}]")

    print(
        "\nIndica los campos que deseas ELIMINAR:\n"
        "  - Números separados por comas o espacios (ej: 1, 3, 5)\n"
        "  - Rangos (ej: 2-6)\n"
        "  - Nombres exactos (ej: tvg-logo, tvg-overview)\n"
        "  - Escribe 'todos' para eliminar todos los campos\n"
        "  - Pulsa Enter vacío para cancelar"
    )

    while True:
        try:
            raw_choice = input("\nCampos a eliminar: ")
        except (EOFError, KeyboardInterrupt):
            print("\nOperación cancelada.")
            return

        if not raw_choice.strip():
            print("No se seleccionó ningún campo. Operación cancelada.")
            return

        try:
            selected = parse_selection(raw_choice, options)
            break
        except ValueError as exc:
            print(f"Error: {exc}. Inténtalo de nuevo.")

    remove_extinf: Set[str] = {name for kind, name, _ in selected if kind == "extinf"}
    remove_extm3u: Set[str] = {name for kind, name, _ in selected if kind == "extm3u"}
    remove_directives: Set[str] = {name for kind, name, _ in selected if kind == "directive"}

    print("\nSe eliminarán los siguientes campos:")
    for kind, name, count in selected:
        print(f"  - {name} [{labels[kind]}]")

    cleaned_lines, removed_attrs, removed_lines = clean_m3u_lines(
        lines, remove_extinf, remove_extm3u, remove_directives
    )

    output_path = build_output_path(input_path)
    out_encoding = "utf-8" if encoding == "utf-8-sig" else encoding
    with output_path.open("w", encoding=out_encoding, newline="") as f:
        f.writelines(cleaned_lines)

    orig_size = input_path.stat().st_size
    new_size = output_path.stat().st_size
    saved_bytes = orig_size - new_size

    print("\n¡Limpieza completada!")
    print(f"  Archivo generado:      {output_path}")
    print(f"  Atributos eliminados:  {removed_attrs}")
    if removed_lines:
        print(f"  Directivas eliminadas: {removed_lines}")
    print(f"  Tamaño original:       {orig_size:,} bytes")
    print(f"  Tamaño nuevo:          {new_size:,} bytes (ahorro: {saved_bytes:,} bytes)")


if __name__ == "__main__":
    main()
