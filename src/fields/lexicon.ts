/**
 * Fields used by the lexicon blocks.
 *
 * The lexicon, group and output-column pickers read their options from the
 * cached lexicon metadata (fetching it on first use), the enum field offers
 * the columns' `enumvars` labels as a fixed dropdown, and the macro field
 * offers the fetched macro table. Long option lists are filtered by
 * `FlexibleDropdown`.
 */

import * as Blockly from "blockly";
import {
  getMacroEntries,
  loadMacroEntries,
  macroTableStatus,
} from "../api/macros";
import {
  getCachedLexiconMeta,
  getCachedLexiconNames,
  loadLexiconList,
  loadLexiconMeta,
  type LexiconMeta,
} from "../api/lexicons";
import {
  findEnclosingGroup,
  findEnclosingLexicon,
  lexiconBlockName,
  lexiconName,
} from "../dsl/lexicon-context";
import { FlexibleDropdown, type DropdownJson } from "./flexible-dropdown";

const DEFAULT_LEXICON = "词";

// Lexicon name ===============================================================

function lexiconNameOptions(): Blockly.MenuOption[] {
  const names = getCachedLexiconNames();
  if (!names) {
    void loadLexiconList().catch(() => {});
    return [[DEFAULT_LEXICON, DEFAULT_LEXICON]];
  }
  return names.map((name): Blockly.MenuOption => [name, name]);
}

export class FieldLexiconName extends FlexibleDropdown {
  constructor(value: string = DEFAULT_LEXICON) {
    super(lexiconNameOptions, value);
  }

  static override fromJson(options: DropdownJson): FieldLexiconName {
    return new FieldLexiconName(
      (options as { text?: string }).text ?? DEFAULT_LEXICON,
    );
  }
}

// Schema group ===============================================================

const AUTO_GROUP: Blockly.MenuOption = ["自动", ""];

function metaForBlock(block: Blockly.Block): LexiconMeta | undefined {
  const name = lexiconName(block);
  if (!name) return undefined;
  const meta = getCachedLexiconMeta(name);
  if (!meta) void loadLexiconMeta(name).catch(() => {});
  return meta;
}

export function schemaGroupOptions(block: Blockly.Block): Blockly.MenuOption[] {
  const meta = metaForBlock(block);
  if (!meta) return [AUTO_GROUP];
  return [
    AUTO_GROUP,
    ...meta.schemas.map(({ name }): Blockly.MenuOption => [name, name]),
  ];
}

export class FieldGroupName extends FlexibleDropdown {
  constructor(value = "") {
    super(() => [AUTO_GROUP], value);
  }

  static override fromJson(options: DropdownJson): FieldGroupName {
    return new FieldGroupName((options as { text?: string }).text ?? "");
  }
}

// Output column ==============================================================
//
// 默认 (the default) or one of the lexicon's columns.

const MAIN_FIELD: Blockly.MenuOption = ["默认", ""];

export function columnOptions(block: Blockly.Block): Blockly.MenuOption[] {
  const name = String(block.getFieldValue("NAME") ?? "");
  if (!name) return [MAIN_FIELD];
  const meta = getCachedLexiconMeta(name);
  if (!meta) {
    void loadLexiconMeta(name).catch(() => {});
    return [MAIN_FIELD];
  }
  return [
    MAIN_FIELD,
    ...meta.columns.map(({ name }): Blockly.MenuOption => [name, name]),
  ];
}

export class FieldLexiconField extends FlexibleDropdown {
  constructor(value = "") {
    super(() => [MAIN_FIELD], value);
  }

  static override fromJson(options: DropdownJson): FieldLexiconField {
    return new FieldLexiconField((options as { text?: string }).text ?? "");
  }
}

// Enum value =================================================================
//
// Fixed dropdown over the `enumvars` labels the lexicon metadata publishes for
// the columns relevant to this block.

/**
 * Enum labels published in the lexicon metadata for this block's group. The
 * column belongs to the enclosing 组 when one is set; without a group, only
 * columns of schema groups that can run SEnum queries are considered, falling
 * back to every enum column when the metadata has no such schema.
 */
function enumVars(block: Blockly.Block | null | undefined): string[] {
  if (!block) return [];
  const lexicon = findEnclosingLexicon(block);
  const name = lexicon ? lexiconBlockName(lexicon) : "";
  if (!name) return [];
  const meta = getCachedLexiconMeta(name);
  if (!meta) {
    void loadLexiconMeta(name).catch(() => {});
    return [];
  }
  const groupBlock = findEnclosingGroup(block);
  const group = groupBlock ? String(groupBlock.getFieldValue("GROUP") ?? "") : "";
  let columns = meta.columns.filter((column) => column.enumVars.length > 0);
  if (group) {
    columns = columns.filter((column) => column.groups.includes(group));
  } else {
    const schemaGroups = new Set(
      meta.schemas
        .filter((schema) => schema.types.includes("SEnum"))
        .map((schema) => schema.name),
    );
    const inSchemas = columns.filter((column) =>
      column.groups.some((item) => schemaGroups.has(item)),
    );
    if (inSchemas.length > 0) columns = inSchemas;
  }
  return [...new Set(columns.flatMap((column) => column.enumVars))];
}

export function enumValueOptions(block: Blockly.Block): Blockly.MenuOption[] {
  return enumVars(block).map((value): Blockly.MenuOption => [value, value]);
}

export class FieldEnumValue extends FlexibleDropdown {
  constructor(value = "") {
    super(() => [], value);
  }

  static override fromJson(options: Blockly.FieldConfig): FieldEnumValue {
    return new FieldEnumValue((options as { text?: string }).text ?? "");
  }

  /**
   * Only the lexicon's `enumvars` labels are accepted once the metadata has
   * arrived. While it is still on its way the saved value is let through, so
   * restoring a workspace does not lose the user's choice.
   */
  protected override doClassValidation_(newValue?: string): string | null {
    const value = newValue ?? "";
    const options = this.getOptions(false);
    if (options.length === 0) return value;
    return options.some(
      (option) => option !== "separator" && option[1] === value,
    )
      ? value
      : null;
  }
}

// Macro name =================================================================
//
// Searchable dropdown over the macro table (`src/api/macros.ts`, fetched from
// the public `reserved/alias.tsv`). Only table entries are valid: unlike the
// lexicon picker there is no free-text editor.

const DEFAULT_MACRO = "一";

function macroOptions(): Blockly.MenuOption[] {
  return getMacroEntries().map(({ key }): Blockly.MenuOption => [key, key]);
}

export class FieldMacroName extends FlexibleDropdown {
  constructor(value = DEFAULT_MACRO) {
    super(macroOptions, value);
  }

  static override fromJson(options: Blockly.FieldConfig): FieldMacroName {
    void loadMacroEntries();
    return new FieldMacroName(
      (options as { text?: string }).text ?? DEFAULT_MACRO,
    );
  }

  /**
   * Only the fetched table's keys are accepted. While the table is still on
   * its way the saved value is let through, so restoring a workspace does not
   * lose the user's choice.
   */
  protected override doClassValidation_(newValue?: string): string | null {
    const value = newValue ?? "";
    if (macroTableStatus() !== "ready") return value;
    return this.getOptions(false).some(
      (option) => option !== "separator" && option[1] === value,
    )
      ? value
      : null;
  }

  protected override showEditor_(e?: MouseEvent): void {
    // Keep retrying a failed request; the menu opens with what is loaded now.
    void loadMacroEntries();
    super.showEditor_(e);
  }
}

// Registration ===============================================================

Blockly.fieldRegistry.register("field_lexicon_name", FieldLexiconName);
Blockly.fieldRegistry.register("field_lexicon_field", FieldLexiconField);
Blockly.fieldRegistry.register("field_group_name", FieldGroupName);
Blockly.fieldRegistry.register("field_enum_value", FieldEnumValue);
Blockly.fieldRegistry.register("field_macro_name", FieldMacroName);
