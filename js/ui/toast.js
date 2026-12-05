// Short status messages at the bottom of the screen.

let toastTimeout = null;
export function showToast(msg) {
    const banner = document.getElementById('toastBanner');
    const label = document.getElementById('toastMessage');
    label.textContent = msg;
    banner.classList.remove('opacity-0', 'translate-y-2');
    banner.classList.add('opacity-100', 'translate-y-0');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        banner.classList.remove('opacity-100', 'translate-y-0');
        banner.classList.add('opacity-0', 'translate-y-2');
    }, 2200);
}
