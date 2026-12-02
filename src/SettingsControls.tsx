import type { CSSProperties } from 'react'

// Переключатель и ползунок окна настроек — оба на общих классах .sw и .slider
// (Stylebook, «Переключатель» и «Ползунок»). Системные элементы остаются под
// ними: чекбокс и range несут клавиатуру, фокус и слово для читалки, а вид
// рисуют .sw и .slider. Второго вида ползунка в приложении нет.

/** Переключатель: скрытый чекбокс держит состояние, соседний .sw его рисует. */
export function Switch({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <>
      <input
        type="checkbox"
        role="switch"
        className="sw-check"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={checked ? 'sw on' : 'sw'} aria-hidden="true">
        <i />
      </span>
    </>
  )
}

/** Ползунок с числом рядом: без видимого значения по одной ручке не понять,
 * 1.0× там или 4.7×. Положение для заполнения — локальное свойство --p (0…1). */
export function Slider({
  min,
  max,
  step,
  value,
  disabled,
  format,
  onChange,
}: {
  min: number
  max: number
  step: number
  value: number
  disabled?: boolean
  format: (value: number) => string
  onChange: (value: number) => void
}) {
  const p = Math.min(1, Math.max(0, (value - min) / (max - min)))
  return (
    <div className="slider-row">
      <input
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--p': String(p) } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="slider-value">{format(value)}</span>
    </div>
  )
}
