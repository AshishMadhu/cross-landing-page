// Match the crossing-page dock and reading progress.
(function () {
  var hero = document.getElementById('top');
  var dock = document.getElementById('dock');
  var progress = document.getElementById('progress');
  var ticking = false;

  function update() {
    ticking = false;
    var distance = document.documentElement.scrollHeight - window.innerHeight;
    var y = window.scrollY;
    progress.style.transform = 'scaleX(' + (distance > 0 ? Math.min(1, y / distance) : 0) + ')';
    dock.classList.toggle('on', y > hero.offsetHeight * .6);
  }

  function scheduleUpdate() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  }

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  update();
})();
