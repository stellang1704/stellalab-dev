export default {
  id: 'not-found',
  title: 'Not found',
  mount({ root }) {
    root.innerHTML = `<section class="panel"><p class="kicker">404</p><h1>Route not found</h1>
      <p class="subtitle">This path is not part of the portfolio.</p><a class="btn" href="/" data-link>← Home</a></section>`;
  },
  unmount() {},
};
