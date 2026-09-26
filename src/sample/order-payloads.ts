export const expectedOrder = {
  orderId: "ORD-1001",
  status: "processing",
  total: 129.97,
  currency: "USD",
  customer: {
    id: "CUS-42",
    name: "Asha Rao",
    email: "asha@example.com",
  },
  items: [
    {
      productId: "SKU-RED-CHAIR",
      name: "Red Chair",
      quantity: 2,
      unitPrice: 49.99,
    },
    {
      productId: "SKU-LAMP",
      name: "Desk Lamp",
      quantity: 1,
      unitPrice: 29.99,
    },
  ],
};

export const brokenOrder = {
  ...expectedOrder,
  total: "129.97",
  customer: {
    id: expectedOrder.customer.id,
    name: expectedOrder.customer.name,
  },
  items: [
    {
      ...expectedOrder.items[0],
      quantity: "2",
    },
    expectedOrder.items[1],
  ],
};

export const correctedOrder = structuredClone(expectedOrder);
