import { useEffect, useId, useMemo, useRef, useState } from 'react'

/**
 * Searchable locality field. Agents can pick from the list or type a locality
 * that isn't in it (the estimate is then flagged as low confidence).
 */
export default function LocalityCombobox({ id, localities, value, onChange, error, disabled, unavailable }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const listRef = useRef(null)

  const matches = useMemo(() => {
    const query = value.trim().toLowerCase()
    if (!query) return localities
    const starts = localities.filter((name) => name.toLowerCase().startsWith(query))
    const contains = localities.filter((name) => !name.toLowerCase().startsWith(query) && name.toLowerCase().includes(query))
    return [...starts, ...contains]
  }, [localities, value])

  const known = localities.some((name) => name.toLowerCase() === value.trim().toLowerCase())

  useEffect(() => {
    if (active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function choose(name) {
    onChange(name)
    setOpen(false)
    setActive(-1)
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActive((i) => Math.min(i + 1, matches.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter' && open && active >= 0 && matches[active]) {
      event.preventDefault() // pick the option instead of submitting the form
      choose(matches[active])
    } else if (event.key === 'Escape') {
      setOpen(false)
      setActive(-1)
    }
  }

  const showList = open && !disabled

  return (
    <div className="combobox">
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        placeholder={unavailable ? 'Localities unavailable' : disabled ? 'Loading localities…' : 'Search localities, e.g. Andheri West'}
        value={value}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(event) => {
          onChange(event.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul className="combobox-list" id={listId} role="listbox" ref={listRef}>
          {matches.map((name, i) => (
            <li
              key={name}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : undefined}
              // mousedown, not click, so it fires before the input loses focus
              onMouseDown={(event) => {
                event.preventDefault()
                choose(name)
              }}
              onMouseEnter={() => setActive(i)}
            >
              {name}
            </li>
          ))}
          {matches.length === 0 && (
            <li className="combobox-empty" role="presentation">
              No match. You can still use “{value.trim()}”, but the estimate will be low confidence.
            </li>
          )}
        </ul>
      )}
      {!showList && !error && value.trim() && !known && localities.length > 0 && (
        <p className="field-hint warn">Not in our listing data. The estimate won’t account for this location.</p>
      )}
    </div>
  )
}
