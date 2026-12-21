# Asistente Transaccional

Prototipo de **Agrobot transaccional**: un asistente que, además de responder, carga datos en el sistema por chat. El usuario escribe "mañana a las 15 fumigá el lote 5" y el Agrobot arma un borrador, pide confirmación y lo registra.

Proyecto de Luka Lombardi, parte de BITTI.

## Cómo responde

- **Todo ok:** muestra el resumen, el usuario confirma y se carga.
- **Falta información:** pregunta solo lo que falta.
- **Rompe una regla de negocio:** el backend rechaza y el Agrobot explica el motivo.

El Agrobot no valida nada por su cuenta: usa los mismos endpoints y validaciones del sistema, con el token y el rol del usuario que le habla.

## Origen

Parte de **AgroControl**, el sistema de gestión agrícola desarrollado para el Seminario Integrador por Juancruz Petazzi Cardetti, Agustín Gabriel Renzi y Luka Lombardi:

- `backend/`: copia de [Seminario-integrador](https://github.com/petazzijuann/Seminario-integrador) (Node, Express 5, TypeScript, MikroORM, PostgreSQL).
- `frontend/`: copia de [seminario_integrador_frontend](https://github.com/petazzijuann/seminario_integrador_frontend) (React, Vite).

Este prototipo corre contra una **base de pruebas separada** con datos inventados. No usa la base de producción de AgroControl.

## Levantarlo

```bash
cd backend
cp .env.example .env   # completar con la base de pruebas
pnpm install           # requiere pnpm 11 (npm i -g pnpm@11)
pnpm seed              # crea las tablas y carga datos de ejemplo inventados
pnpm dev               # http://localhost:3000

cd ../frontend
npm install
npm run dev            # /api se reenvía al backend local
```

## Datos de ejemplo (`pnpm seed`)

Usuarios `admin@prueba.com`, `ingeniero@prueba.com` y `productor@prueba.com`, contraseña `prueba123`.

| Lote | Situación | Al registrar una labor |
|---|---|---|
| 5 | Soja sembrada, campaña abierta | Se carga |
| 1 | Maíz sembrado, ya tiene Fumigación el 15/12/2026 | 409 labor repetida (misma fecha) |
| 3 | Trigo cosechado | 409 el lote no está Sembrado |
| 4 | Sembrado en una campaña cerrada | 409 la campaña no está Abierta |
| 2 | Libre | No aparece entre los lotes sembrados |

La labor "Rastreo" está inactiva (409). Con el usuario Productor cualquier carga da 403.
