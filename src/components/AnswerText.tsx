import { parseAnswer, splitBold } from '../lib/answerText.ts'

const Line = ({ text }: { text: string }) =>
  splitBold(text).map((part, index) => (index % 2 === 1 ? <b key={index}>{part}</b> : part))

/** AI 的回答，只排版段落、條列和粗體 */
export const AnswerText = ({ text }: { text: string }) => (
  <div className="answer">
    {parseAnswer(text).map(({ kind, lines }, index) =>
      kind === 'list' ? (
        <ul key={index}>
          {lines.map((line, order) => (
            <li key={order}>
              <Line text={line} />
            </li>
          ))}
        </ul>
      ) : (
        <p key={index}>
          <Line text={lines.join('\n')} />
        </p>
      ),
    )}
  </div>
)
