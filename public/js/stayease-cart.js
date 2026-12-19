// Quản lý giỏ hàng VietChill bằng JavaScript thuần + localStorage
const VietChill_CART_KEY = 'VietChill_nosql_cart_v1';

const VietChillCart = {
    getItems() {
        try {
            const raw = localStorage.getItem(VietChill_CART_KEY);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    },

    saveItems(items) {
        localStorage.setItem(VietChill_CART_KEY, JSON.stringify(items));
        this.updateBadge();
    },

    addItem(item) {
        const items = this.getItems();
        const keyMatch = (x) =>
            x.listingId === item.listingId &&
            (x.roomCode || '') === (item.roomCode || '') &&
            x.checkInDate === item.checkInDate &&
            x.checkOutDate === item.checkOutDate;

        const existingIndex = items.findIndex(keyMatch);
        if (existingIndex >= 0) {
            items[existingIndex] = item;
        } else {
            items.push(item);
        }
        this.saveItems(items);
    },

    removeItem(index) {
        const items = this.getItems();
        items.splice(index, 1);
        this.saveItems(items);
    },

    clear() {
        localStorage.removeItem(VietChill_CART_KEY);
        this.updateBadge();
    },

    formatMoney(amount) {
        return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + 'đ';
    },

    calculateItemSubTotal(item) {
        if (item.listingType === 'Tour') {
            return (item.unitPrice || 0) * (item.guestsCount || 1);
        }
        const start = new Date(item.checkInDate);
        const end = new Date(item.checkOutDate);
        const diffDays = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
        return (item.unitPrice || 0) * diffDays;
    },

    getSubTotal() {
        return this.getItems().reduce((sum, item) => sum + this.calculateItemSubTotal(item), 0);
    },

    updateBadge() {
        const count = this.getItems().length;
        document.querySelectorAll('.VietChill-cart-badge, .VJhill-cart-badge').forEach((el) => {
            el.textContent = count;
            el.style.display = count > 0 ? 'inline-block' : 'none';
        });
    }
};

window.VJhillCart = VietChillCart;

document.addEventListener('DOMContentLoaded', () => {
    VietChillCart.updateBadge();
});
