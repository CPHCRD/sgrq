import './vendor.js';
import App from './app/index.js';

const app = (window.app = new App());

$(() => {
  app
    .run()
    .then(() => {
      if (!window.location.hash || window.location.hash[0] !== '#') {
        app.router.go('/');
      }
      app.dom.hideLoader();
    })
    .catch(err => {
      console.error(err);
      app.dom.showFatalError(err);
    });
});
