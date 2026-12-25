import { settings, updateSettings, type ThemeChoice } from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import { Icon } from './Icon.tsx'
import { Menu, MenuCheck } from './Menu.tsx'

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: '跟隨系統' },
  { value: 'light', label: '淺色' },
  { value: 'dark', label: '深色' },
]

/** 深淺色和漲跌顏色，每個畫面都能切換 */
export function AppearanceMenu() {
  const { theme, upDown } = useStore(settings)
  return (
    <Menu label={<Icon name="theme" />} title="外觀" iconOnly>
      {THEMES.map(({ value, label }) => (
        <MenuCheck
          key={value}
          radio="theme"
          label={label}
          checked={theme === value}
          onChange={() => updateSettings({ theme: value })}
        />
      ))}
      <hr />
      <MenuCheck
        radio="up-down"
        label="紅漲綠跌"
        checked={upDown === 'red-up'}
        onChange={() => updateSettings({ upDown: 'red-up' })}
      />
      <MenuCheck
        radio="up-down"
        label="綠漲紅跌"
        checked={upDown === 'green-up'}
        onChange={() => updateSettings({ upDown: 'green-up' })}
      />
    </Menu>
  )
}
