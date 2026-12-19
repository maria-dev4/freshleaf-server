export const DELIVERY_CHARGE = 60;
export const FREE_DELIVERY_ABOVE = 1500;

export const buildGroups = (items) => {
  const map = new Map();

  for (const item of items) {
    const key = String(item.product.store);
    if (!map.has(key)) {
      map.set(key, {
        store: item.product.store,
        storeName: item.product.storeName,
        manager: item.product.manager,
        items: [],
      });
    }
    map.get(key).items.push(item);
  }

  return [...map.values()].map((group) => {
    const subtotal = group.items.reduce(
      (sum, item) => sum + item.product.price * item.quantity,
      0,
    );
    const payable = group.items.reduce(
      (sum, item) => sum + item.product.finalPrice * item.quantity,
      0,
    );
    const deliveryCharge = payable >= FREE_DELIVERY_ABOVE ? 0 : DELIVERY_CHARGE;
    return {
      ...group,
      subtotal,
      discount: subtotal - payable,
      deliveryCharge,
      total: payable + deliveryCharge,
    };
  });
};
