// The GuessNYC photo review's window body (window kind 'gnreview', opened by typing review in the terminal; not in help
// or tab completion): Max looks at the photos players send to GuessNYC and picks or declines each, signed in through
// the catalog. This part is in the desktop's bundle; the review itself (Review.jsx, its styles and helpers) loads the
// first time the window opens. A load that fails is tried once more, and after that the window says so in the
// desktop's own styles.
import { Component, lazy, Suspense } from 'react';
import { Disc } from '../os/icons';

const load = () => import('./Review.jsx');
const Review = lazy(() => load().catch(() => load()));

function Head({ sub }) {
  return (
    <header className="wh">
      <Disc tint="scenes" glyph="eye" />
      <div><h2>photo review</h2><p className="sub">{sub}</p></div>
    </header>
  );
}

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <>
        <Head sub="did not load" />
        <p role="alert" style={{ margin: 0, padding: '4px 26px 24px', font: '500 13px/1.6 var(--mono)', color: 'var(--ink-2)' }}>
          the photo review could not load. reload the page to try again.
        </p>
      </>
    );
  }
}

export function ReviewApp({ win }) {
  return (
    <Boundary>
      <Suspense fallback={<Head sub="loading" />}>
        <Review win={win} />
      </Suspense>
    </Boundary>
  );
}
