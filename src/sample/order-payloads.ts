/** The sample shown to new users: an order API with a broken and a fixed answer. */
export const SAMPLE_CHECK_NAME = "Sample order";
export const SAMPLE_PATH = "/api/sample/orders/1001";

export type SampleResponse = "broken" | "fixed";

export const expectedOrder = {
  orderId: "ORD-1001",
  status: "processing",
  total: 129.97,
  customer: {
    name: "Asha Rao",
    email: "asha@example.com",
  },
  items: [
    { name: "Red Chair", quantity: 2, unitPrice: 49.99 },
    { name: "Desk Lamp", quantity: 1, unitPrice: 29.99 },
  ],
};

export const sampleOrders: Record<SampleResponse, unknown> = {
  broken: {
    ...expectedOrder,
    total: "129.97",
    customer: { name: "Asha Rao" },
    items: [
      { name: "Red Chair", quantity: "2", unitPrice: 49.99 },
      expectedOrder.items[1],
    ],
  },
  fixed: expectedOrder,
};
