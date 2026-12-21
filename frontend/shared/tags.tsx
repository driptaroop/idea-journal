import { useId, useRef, useState } from "react";
import { Plus, Tag, X } from "lucide-react";

const key = (name: string) => name.trim().toLowerCase();
export function mergeTags(selected: string[], input: string, known: string[]) {
  const result = [...selected];
  for (const raw of input.split(/[,\n]/)) {
    const name = raw.trim();
    if (!name || result.some((t) => key(t) === key(name))) continue;
    result.push(known.find((t) => key(t) === key(name)) ?? name);
  }
  return result;
}

export function tagTone(name: string) {
  let hash = 0;
  for (const char of key(name)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ["ochre", "lagoon", "rose", "sky", "plum", "blue", "leaf"][hash % 7];
}

export function TagEditor({
  selected,
  known,
  query,
  onChange,
}: {
  selected: string[];
  known: string[];
  query: string;
  onChange: (tags: string[], query: string) => void;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);
  const search = key(query);
  const rank = (name: string) =>
    key(name) === search ? 0 : key(name).startsWith(search) ? 1 : 2;
  const has = (name: string) => selected.some((t) => key(t) === key(name));
  const options = known
    .filter((name) => !has(name) && key(name).includes(search))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .slice(0, 5);
  const create = search && !has(query) && !known.some((t) => key(t) === search);
  if (create) options.push(query.trim());
  const open = focused && options.length > 0;
  function change(names: string[], value = "") {
    onChange(names, value);
    setActive(-1);
  }
  function add(name: string) {
    change(mergeTags(selected, name, known));
    field.current?.focus();
  }
  return (
    <div className="tag-editor">
      <label htmlFor={id}>
        <Tag />
        Tags
      </label>
      <div className="tag-field">
        {selected.map((name) => (
          <button
            type="button"
            className={"tag-chip " + tagTone(name)}
            key={name}
            aria-label={"Remove tag " + name}
            onClick={() => {
              change(
                selected.filter((t) => t !== name),
                query,
              );
              field.current?.focus();
            }}
          >
            {name}
            <X />
          </button>
        ))}
        <input
          id={id}
          ref={field}
          value={query}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? id + "-list" : undefined}
          aria-activedescendant={
            open && options[active] ? id + "-" + active : undefined
          }
          aria-describedby={id + "-hint"}
          autoComplete="off"
          maxLength={240}
          placeholder="Find or create a tag"
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            setActive(-1);
          }}
          onChange={(e) => {
            const parts = e.target.value.split(",");
            const rest = parts.pop()!;
            change(mergeTags(selected, parts.join(","), known), rest);
            setFocused(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(options[active] ?? query);
            } else if (e.key === "Backspace" && !query && selected.length) {
              change(selected.slice(0, -1));
            } else if (
              (e.key === "ArrowDown" || e.key === "ArrowUp") &&
              options.length
            ) {
              e.preventDefault();
              setFocused(true);
              setActive(
                e.key === "ArrowDown"
                  ? (active + 1) % options.length
                  : active <= 0
                    ? options.length - 1
                    : active - 1,
              );
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              setFocused(false);
              setActive(-1);
            }
          }}
        />
      </div>
      <small id={id + "-hint"}>
        {search && has(query)
          ? "Already added."
          : "Choose a tag or press Enter to add one."}
      </small>
      {open && (
        <div
          className="suggestions"
          id={id + "-list"}
          role="listbox"
          aria-label="Suggested tags"
        >
          {options.map((name, n) => (
            <button
              type="button"
              role="option"
              key={name}
              id={id + "-" + n}
              aria-selected={active === n}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(name)}
            >
              <Plus />
              {create && name === query.trim() ? "Create “" + name + "”" : name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
