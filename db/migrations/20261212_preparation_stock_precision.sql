ALTER TABLE stock_lots ALTER COLUMN quantity TYPE numeric(14,5);
ALTER TABLE preparation_stock_counts
  ALTER COLUMN previous_quantity TYPE numeric(17,5),
  ALTER COLUMN counted_quantity TYPE numeric(17,5),
  ALTER COLUMN delta TYPE numeric(17,5);
