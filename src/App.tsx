import './App.css'
import heroImage from './assets/site-hero.png'
import signalImage from './assets/site-signal.png'
import profileImage from './assets/site-profile.png'

const stages = [
  'Wavelet',
  'MAD',
  'Kalman',
  'PACF',
  'EWMA',
  'GARCH(1,1)',
  'CUSUM',
  'MTF',
]

const history = [
  { asset: 'BTC/USDT', direction: 'CALL', expiry: '3m', confidence: '74%', outcome: 'PENDING' },
  { asset: 'SOL/USDT', direction: 'NO TRADE', expiry: '5m', confidence: '58%', outcome: 'SKIP' },
  { asset: 'ETH/USDT', direction: 'PUT', expiry: '2m', confidence: '69%', outcome: 'WIN' },
]

function App() {
  return (
    <main className="app">
      <header className="hero">
        <p className="label">CryptoAnalys signal desk</p>
        <h1>Live сигналы: CALL / PUT / НЕТ СДЕЛКИ</h1>
        <p className="subtitle">
          Выберите рынок, инструмент и экспирацию. Сервис показывает сигнал и уровень
          согласованности по 8 этапам анализа. Сделку вы открываете самостоятельно.
        </p>
        <img src={heroImage} alt="CryptoAnalys hero" className="shot" />
      </header>

      <section className="panel">
        <div className="row">
          <label>
            Рынок
            <select defaultValue="live">
              <option value="live">Live</option>
              <option value="otc">OTC (demo)</option>
            </select>
          </label>
          <label>
            Инструмент
            <select defaultValue="BTC/USDT">
              <option>BTC/USDT</option>
              <option>ETH/USDT</option>
              <option>SOL/USDT</option>
              <option>XRP/USDT</option>
              <option>BNB/USDT</option>
            </select>
          </label>
          <label>
            Экспирация
            <select defaultValue="3m">
              <option>1m</option>
              <option>2m</option>
              <option>3m</option>
              <option>5m</option>
              <option>15m</option>
            </select>
          </label>
        </div>
        <button type="button">Получить сигнал</button>

        <article className="signal">
          <div>
            <p className="k">Direction</p>
            <p className="v call">CALL</p>
          </div>
          <div>
            <p className="k">Agreement</p>
            <p className="v">74%</p>
          </div>
          <div>
            <p className="k">Signal time</p>
            <p className="v mono">19:12:40 (Asia/Qyzylorda)</p>
          </div>
          <div>
            <p className="k">Entry window</p>
            <p className="v mono">00:00:22</p>
          </div>
        </article>
      </section>

      <section className="pipeline">
        <h2>8-stage pipeline</h2>
        <ul>
          {stages.map((stage, idx) => (
            <li key={stage}>
              <span>{idx + 1}. {stage}</span>
              <span className={idx >= 6 ? 'soft' : 'pass'}>{idx >= 6 ? 'soft-pass' : 'pass'}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="gallery">
        <img src={signalImage} alt="Signal layout" />
        <img src={profileImage} alt="Profile settings" />
      </section>

      <section className="history">
        <h2>История сигналов</h2>
        <ul>
          {history.map((item) => (
            <li key={`${item.asset}-${item.direction}-${item.expiry}`}>
              <span>{item.asset}</span>
              <span>{item.direction}</span>
              <span>{item.expiry}</span>
              <span>{item.confidence}</span>
              <span>{item.outcome}</span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="foot">
        <p>
          Дисклеймер: agreement показывает согласованность этапов, а не гарантированную
          вероятность выигрыша. Это не финансовая рекомендация.
        </p>
        <p>Сервис не запрашивает логин и пароль от брокера.</p>
      </footer>
    </main>
  )
}

export default App
