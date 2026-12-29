import { TaskType } from '../tasks/task-type.enum';
import { UserRole } from '../users/user-role.enum';
import { DocStartController } from './doc-start.controller';
import { MaintenanceLogsService } from './maintenance-logs.service';

describe('DocStartController', () => {
  const service = { recordDocStart: jest.fn().mockResolvedValue({ docGapStart: 5 }) };
  const controller = new DocStartController(service as unknown as MaintenanceLogsService);

  it('registra lo que faltaba al empezar y devuelve el valor guardado', async () => {
    const dto = { type: TaskType.UPS_CONTROL, docCheck: [] };
    await expect(controller.record('task-1', dto)).resolves.toEqual({ docGapStart: 5 });
    expect(service.recordDocStart).toHaveBeenCalledWith('task-1', dto);
  });

  it('solo para quienes pueden ejecutar tareas', () => {
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(Reflect.getMetadata('roles', DocStartController.prototype.record)).toEqual([
      UserRole.ADMIN,
      UserRole.TL,
      UserRole.TECHNICIAN,
    ]);
  });
});
