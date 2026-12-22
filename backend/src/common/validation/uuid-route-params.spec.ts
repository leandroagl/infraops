import {
  ParseIntPipe,
  ParseUUIDPipe,
  PipeTransform,
  Type,
} from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { readdirSync, statSync } from 'fs';
import { join } from 'path';

/**
 * Regresión: todo @Param('id') o @Param('<algo>Id') tiene que validarse con un pipe
 * (ParseUUIDPipe para ids de InfraOps, ParseIntPipe para ids de InfraDoc/PRTG).
 * Sin pipe, un id inválido llega a Postgres y vuelve como 500 en vez de 400.
 */

type Pipe = Type<PipeTransform> | PipeTransform;
interface RouteArg {
  index: number;
  data?: unknown;
  pipes?: Pipe[];
}

const SRC = join(__dirname, '..', '..');

function controllerFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return controllerFiles(full);
    return name.endsWith('.controller.ts') ? [full] : [];
  });
}

function isIdPipe(pipe: Pipe): boolean {
  const ctor = typeof pipe === 'function' ? pipe : pipe.constructor;
  return ctor === ParseUUIDPipe || ctor === ParseIntPipe;
}

function unvalidatedIdParams(): string[] {
  const offenders: string[] = [];
  for (const file of controllerFiles(SRC)) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(file) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      if (typeof exported !== 'function') continue;
      const proto = (exported as { prototype: object }).prototype;
      for (const method of Object.getOwnPropertyNames(proto)) {
        const args = Reflect.getMetadata(
          ROUTE_ARGS_METADATA,
          exported,
          method,
        ) as Record<string, RouteArg> | undefined;
        if (!args) continue;
        for (const [key, arg] of Object.entries(args)) {
          const isParam = key.startsWith(`${RouteParamtypes.PARAM}:`);
          const name = typeof arg.data === 'string' ? arg.data : '';
          if (!isParam || !/^(id|[a-z]+Id)$/.test(name)) continue;
          if (!(arg.pipes ?? []).some(isIdPipe)) {
            offenders.push(`${exported.name}.${method}(@Param('${name}'))`);
          }
        }
      }
    }
  }
  return offenders;
}

describe('ids en rutas', () => {
  it('todos los @Param de id tienen ParseUUIDPipe o ParseIntPipe', () => {
    expect(unvalidatedIdParams()).toEqual([]);
  });
});
