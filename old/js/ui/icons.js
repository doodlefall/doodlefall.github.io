// Swapping a Lucide icon after the page has loaded.
// Lucide turns each <i data-lucide> into an <svg>, so changing the old element does nothing:
// put a fresh <i> in its place and let Lucide draw it again.
export function setIcon(id, name, classes) {
    const old = document.getElementById(id);
    if (!old) return;
    const icon = document.createElement('i');
    icon.id = id;
    icon.setAttribute('data-lucide', name);
    icon.setAttribute('class', classes);
    old.replaceWith(icon);
    lucide.createIcons();
}
