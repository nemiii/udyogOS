/**
 * Orders IPC Handlers
 */

import { ipcMain } from 'electron';
import { OrderRepository } from '../../database/repositories/orders';
import type {
  Order,
  OrderWithItems,
  CreateOrderInput,
  UpdateOrderInput,
  PaginatedResult,
  ListOptions,
  OrderStatus,
} from '@shared/types';

let orderRepo: OrderRepository | null = null;

function getRepo(): OrderRepository {
  if (!orderRepo) {
    orderRepo = new OrderRepository();
  }
  return orderRepo;
}

export function registerOrderHandlers(): void {
  ipcMain.handle(
    'orders:list',
    async (_, options?: ListOptions): Promise<PaginatedResult<Order>> => {
      return getRepo().list(options);
    }
  );

  ipcMain.handle(
    'orders:get',
    async (_, id: string): Promise<OrderWithItems | null> => {
      return getRepo().getById(id);
    }
  );

  ipcMain.handle(
    'orders:create',
    async (_, input: CreateOrderInput): Promise<Order> => {
      return getRepo().create(input);
    }
  );

  ipcMain.handle(
    'orders:update',
    async (_, id: string, input: UpdateOrderInput): Promise<Order> => {
      return getRepo().update(id, input);
    }
  );

  ipcMain.handle(
    'orders:updateStatus',
    async (_, id: string, status: OrderStatus): Promise<Order> => {
      return getRepo().updateStatus(id, status);
    }
  );

  ipcMain.handle('orders:delete', async (_, id: string): Promise<void> => {
    return getRepo().delete(id);
  });

  ipcMain.handle('orders:getPending', async (): Promise<Order[]> => {
    return getRepo().getPending();
  });

  ipcMain.handle(
    'orders:getByClient',
    async (_, clientId: string): Promise<Order[]> => {
      return getRepo().getByClient(clientId);
    }
  );

  ipcMain.handle('orders:getOverdue', async (): Promise<Order[]> => {
    return getRepo().getOverdue();
  });
}
