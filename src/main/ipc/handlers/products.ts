/**
 * Products IPC Handlers
 */

import { ipcMain } from 'electron';
import { ProductRepository } from '../../database/repositories/products';
import type {
  Product,
  CreateProductInput,
  UpdateProductInput,
  PaginatedResult,
  ListOptions,
} from '@shared/types';

let productRepo: ProductRepository | null = null;

function getRepo(): ProductRepository {
  if (!productRepo) {
    productRepo = new ProductRepository();
  }
  return productRepo;
}

export function registerProductHandlers(): void {
  // List products with pagination
  ipcMain.handle(
    'products:list',
    async (_, options?: ListOptions): Promise<PaginatedResult<Product>> => {
      return getRepo().list(options);
    }
  );

  // Get single product
  ipcMain.handle(
    'products:get',
    async (_, id: string): Promise<Product | null> => {
      return getRepo().getById(id);
    }
  );

  // Create product
  ipcMain.handle(
    'products:create',
    async (_, input: CreateProductInput): Promise<Product> => {
      return getRepo().create(input);
    }
  );

  // Update product
  ipcMain.handle(
    'products:update',
    async (_, id: string, input: UpdateProductInput): Promise<Product> => {
      return getRepo().update(id, input);
    }
  );

  // Delete product (soft delete)
  ipcMain.handle('products:delete', async (_, id: string): Promise<void> => {
    return getRepo().delete(id);
  });

  // Search products
  ipcMain.handle(
    'products:search',
    async (_, query: string): Promise<Product[]> => {
      return getRepo().search(query);
    }
  );

  // Get low stock products
  ipcMain.handle('products:lowStock', async (): Promise<Product[]> => {
    return getRepo().getLowStock();
  });
}
