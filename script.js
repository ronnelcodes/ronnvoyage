// Footer copyright year updates itself every January 1
document.querySelectorAll('[data-year]').forEach(el=>{el.textContent=new Date().getFullYear();});
const toggle = document.querySelector('.menu-toggle');
const menu = document.querySelector('#menu');
if (toggle && menu) {
  const set = open => { menu.classList.toggle('open', open); toggle.setAttribute('aria-expanded', String(open)); toggle.textContent = open ? 'Close' : 'Menu'; };
  toggle.addEventListener('click', () => set(!menu.classList.contains('open')));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('open')) { set(false); toggle.focus(); } });
}

// Home page: the photo follows the trip you choose.
const hero = document.querySelector('.hero-img');
document.querySelectorAll('.starter input[type=radio]').forEach(input => input.addEventListener('change', () => {
  const img = new Image();
  img.onload = () => { if (!input.checked) return; hero.removeAttribute('srcset'); hero.src = input.dataset.img; hero.style.objectPosition = input.dataset.pos; };
  img.src = input.dataset.img;
}));

// Phones: keep "Plan my trip" within reach once the page's own button has scrolled away.
const bar = document.querySelector('.plan-bar'), first = document.querySelector('main .btn');
if (bar && first) new IntersectionObserver(([e]) => bar.classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < 0)).observe(first);
