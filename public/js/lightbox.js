document.addEventListener('DOMContentLoaded', () => {
  const overlay = document.querySelector('[data-role="lightbox"]');
  if (!overlay) return;

  const image = overlay.querySelector('[data-role="lightbox-image"]');
  const closeButton = overlay.querySelector('[data-role="lightbox-close"]');
  const thumbnails = document.querySelectorAll('.screenshot-thumbnail');
  if (!image || !closeButton || thumbnails.length === 0) return;

  const open = (event) => {
    event.preventDefault();
    image.src = event.currentTarget.getAttribute('href');
    overlay.style.display = 'flex';
  };

  const close = () => {
    overlay.style.display = 'none';
    image.src = '';
  };

  thumbnails.forEach((thumbnail) => thumbnail.addEventListener('click', open));
  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && overlay.style.display === 'flex') close();
  });
});
