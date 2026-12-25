interface Props {
  value: number
  /** 這一組當中最大的幅度，畫成一半的寬度 */
  largest: number
  wide?: boolean
}

/** 中間是 0，往右是漲、往左是跌。數字在旁邊，所以螢幕閱讀器不必讀 */
export const ChangeBar = ({ value, largest, wide }: Props) => (
  <span className={wide ? 'sector-bar wide' : 'sector-bar'} aria-hidden="true">
    <span
      className={value < 0 ? 'negative' : ''}
      style={{ width: `${(Math.abs(value) / largest) * 50}%` }}
    />
  </span>
)
