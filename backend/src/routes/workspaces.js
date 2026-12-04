import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { pool, q } from '../db.js';
import { a, isUuid, pathSchema } from '../util.js';
import {
  addVersion,
  currentContent,
  drop,
  restoreContent,
} from '../docs.js';
import { killTerminal } from '../terminal.js';

const RANK = {
  viewer: 1,
  editor: 2,
  owner: 3,
};

const newCode = () =>
  crypto.randomBytes(6).toString('base64url');

export async function roleOf(wsId, userId) {
  if (!isUuid(wsId)) return null;

  const { rows } = await q(
    'SELECT role FROM workspace_members WHERE workspace_id=$1 AND user_id=$2',
    [wsId, userId]
  );

  return rows[0]?.role || null;
}

const need = (min) =>
  a(async (req, res, next) => {
    const role = await roleOf(
      req.params.id,
      req.user.id
    );

    if (!role || RANK[role] < RANK[min]) {
      return res.status(403).json({
        error: 'Sem permissão',
      });
    }

    req.role = role;
    next();
  });

const nameSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export function workspacesRouter(io) {
  const r = Router();

  const notifyTree = (id) =>
    io.to('ws:' + id).emit('tree-changed');

  // ---------------------------------------------------------
  // WORKSPACES
  // ---------------------------------------------------------

  r.get(
    '/',
    a(async (req, res) => {
      const { rows } = await q(
        `SELECT
          w.id,
          w.name,
          w.updated_at,
          m.role,
          (
            SELECT COUNT(*)::int
            FROM workspace_members x
            WHERE x.workspace_id=w.id
          ) AS members
        FROM workspaces w
        JOIN workspace_members m
          ON m.workspace_id=w.id
         AND m.user_id=$1
        ORDER BY w.updated_at DESC`,
        [req.user.id]
      );

      res.json(rows);
    })
  );

  r.post(
    '/',
    a(async (req, res) => {
      const p = nameSchema.safeParse(req.body);

      if (!p.success) {
        return res.status(400).json({
          error: 'Nome inválido',
        });
      }

      const c = await pool.connect();

      try {
        await c.query('BEGIN');

        const { rows } = await c.query(
          `INSERT INTO workspaces(
            name,
            owner_id,
            invite_code
          )
          VALUES ($1,$2,$3)
          RETURNING *`,
          [
            p.data.name,
            req.user.id,
            newCode(),
          ]
        );

        await c.query(
          `INSERT INTO workspace_members
          VALUES ($1,$2,'owner')`,
          [rows[0].id, req.user.id]
        );

        await c.query(
          `INSERT INTO files(
            workspace_id,
            path,
            content
          )
          VALUES ($1,'index.js',$2)`,
          [
            rows[0].id,
            'console.log("teste");\n',
          ]
        );

        await c.query('COMMIT');

        res.json({
          ...rows[0],
          role: 'owner',
        });
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      } finally {
        c.release();
      }
    })
  );

  r.post(
    '/join/:code',
    a(async (req, res) => {
      const { rows } = await q(
        `SELECT id, invite_role
        FROM workspaces
        WHERE invite_code=$1`,
        [String(req.params.code).slice(0, 40)]
      );

      if (!rows[0]) {
        return res.status(404).json({
          error: 'Link inválido ou expirado',
        });
      }

      await q(
        `INSERT INTO workspace_members(
          workspace_id,
          user_id,
          role
        )
        VALUES ($1,$2,$3)
        ON CONFLICT DO NOTHING`,
        [
          rows[0].id,
          req.user.id,
          rows[0].invite_role,
        ]
      );

      res.json({
        id: rows[0].id,
      });
    })
  );

  r.get(
    '/:id',
    need('viewer'),
    a(async (req, res) => {
      const { rows } = await q(
        `SELECT
          id,
          name,
          owner_id,
          invite_code,
          invite_role
        FROM workspaces
        WHERE id=$1`,
        [req.params.id]
      );

      const members = await q(
        `SELECT
          u.id,
          u.name,
          u.email,
          m.role
        FROM workspace_members m
        JOIN users u
          ON u.id=m.user_id
        WHERE m.workspace_id=$1
        ORDER BY m.joined_at`,
        [req.params.id]
      );

      const ws = rows[0];

      if (req.role !== 'owner') {
        delete ws.invite_code;
      }

      res.json({
        ...ws,
        role: req.role,
        members: members.rows,
      });
    })
  );

  r.patch(
    '/:id',
    need('owner'),
    a(async (req, res) => {
      const p = nameSchema.safeParse(req.body);

      if (!p.success) {
        return res.status(400).json({
          error: 'Nome inválido',
        });
      }

      await q(
        `UPDATE workspaces
        SET name=$1,
            updated_at=now()
        WHERE id=$2`,
        [p.data.name, req.params.id]
      );

      res.json({
        ok: true,
      });
    })
  );

  r.delete(
    '/:id',
    need('owner'),
    a(async (req, res) => {
      killTerminal(req.params.id);

      await q(
        'DELETE FROM workspaces WHERE id=$1',
        [req.params.id]
      );

      res.json({
        ok: true,
      });
    })
  );

  r.post(
    '/:id/invite',
    need('owner'),
    a(async (req, res) => {
      const p = z
        .object({
          role: z.enum(['editor', 'viewer']),
          regenerate: z
            .boolean()
            .optional(),
        })
        .safeParse(req.body);

      if (!p.success) {
        return res.status(400).json({
          error: 'Permissão inválida',
        });
      }

      const { rows } = await q(
        `UPDATE workspaces
        SET invite_role=$1,
            invite_code=
              CASE
                WHEN $2
                THEN $3
                ELSE invite_code
              END
        WHERE id=$4
        RETURNING
          invite_code,
          invite_role`,
        [
          p.data.role,
          !!p.data.regenerate,
          newCode(),
          req.params.id,
        ]
      );

      res.json(rows[0]);
    })
  );

  r.patch(
    '/:id/members/:userId',
    need('owner'),
    a(async (req, res) => {
      const p = z
        .object({
          role: z.enum([
            'editor',
            'viewer',
          ]),
        })
        .safeParse(req.body);

      if (
        !p.success ||
        !isUuid(req.params.userId)
      ) {
        return res.status(400).json({
          error: 'Dados inválidos',
        });
      }

      await q(
        `UPDATE workspace_members
        SET role=$1
        WHERE workspace_id=$2
          AND user_id=$3
          AND role<>'owner'`,
        [
          p.data.role,
          req.params.id,
          req.params.userId,
        ]
      );

      io
        .to('ws:' + req.params.id)
        .emit('members-changed');

      res.json({
        ok: true,
      });
    })
  );

  r.delete(
    '/:id/members/:userId',
    need('owner'),
    a(async (req, res) => {
      if (!isUuid(req.params.userId)) {
        return res.status(400).json({
          error: 'Dados inválidos',
        });
      }

      await q(
        `DELETE FROM workspace_members
        WHERE workspace_id=$1
          AND user_id=$2
          AND role<>'owner'`,
        [
          req.params.id,
          req.params.userId,
        ]
      );

      io
        .to('ws:' + req.params.id)
        .emit('members-changed');

      res.json({
        ok: true,
      });
    })
  );

  r.get(
    '/:id/messages',
    need('viewer'),
    a(async (req, res) => {
      const { rows } = await q(
        `SELECT
          m.id,
          m.content,
          m.created_at,
          m.user_id,
          COALESCE(
            u.name,
            '(removido)'
          ) AS name
        FROM messages m
        LEFT JOIN users u
          ON u.id=m.user_id
        WHERE m.workspace_id=$1
        ORDER BY m.created_at DESC
        LIMIT 100`,
        [req.params.id]
      );

      res.json(rows.reverse());
    })
  );

  // ---------------------------------------------------------
  // ARQUIVOS
  // ---------------------------------------------------------

  const fileOf = async (
    wsId,
    fileId
  ) => {
    if (!isUuid(fileId)) {
      return null;
    }

    const { rows } = await q(
      `SELECT *
      FROM files
      WHERE id=$1
        AND workspace_id=$2`,
      [fileId, wsId]
    );

    return rows[0] || null;
  };

  const conflict = (e, res) => {
    if (e.code === '23505') {
      res.status(409).json({
        error:
          'Já existe um item com esse caminho',
      });

      return true;
    }

    return false;
  };

  r.get(
    '/:id/files',
    need('viewer'),
    a(async (req, res) => {
      const { rows } = await q(
        `SELECT
          id,
          path,
          is_folder
        FROM files
        WHERE workspace_id=$1
        ORDER BY path`,
        [req.params.id]
      );

      res.json(rows);
    })
  );

  r.post(
    '/:id/files',
    need('editor'),
    a(async (req, res) => {
      const p = z
        .object({
          path: pathSchema,
          is_folder: z
            .boolean()
            .default(false),
        })
        .safeParse(req.body);

      if (!p.success) {
        return res.status(400).json({
          error:
            p.error.issues[0]?.message ||
            'Caminho inválido',
        });
      }

      const parts =
        p.data.path.split('/');

      try {
        for (
          let i = 1;
          i < parts.length;
          i++
        ) {
          await q(
            `INSERT INTO files(
              workspace_id,
              path,
              is_folder
            )
            VALUES ($1,$2,true)
            ON CONFLICT DO NOTHING`,
            [
              req.params.id,
              parts
                .slice(0, i)
                .join('/'),
            ]
          );
        }

        const { rows } = await q(
          `INSERT INTO files(
            workspace_id,
            path,
            is_folder
          )
          VALUES ($1,$2,$3)
          RETURNING
            id,
            path,
            is_folder`,
          [
            req.params.id,
            p.data.path,
            p.data.is_folder,
          ]
        );

        await q(
          `UPDATE workspaces
          SET updated_at=now()
          WHERE id=$1`,
          [req.params.id]
        );

        notifyTree(req.params.id);

        res.json(rows[0]);
      } catch (e) {
        if (!conflict(e, res)) {
          throw e;
        }
      }
    })
  );

  // Atualiza o conteúdo de um arquivo existente.
  // Usado também pela importação de arquivos locais.
  r.patch(
    '/:id/files/:fileId/content',
    need('editor'),
    a(async (req, res) => {
      const f = await fileOf(
        req.params.id,
        req.params.fileId
      );

      if (!f) {
        return res.status(404).json({
          error:
            'Arquivo não encontrado',
        });
      }

      if (f.is_folder) {
        return res.status(400).json({
          error:
            'Uma pasta não pode receber conteúdo',
        });
      }

      const content = String(
        req.body?.content ?? ''
      );

      if (
        Buffer.byteLength(
          content,
          'utf8'
        ) > 2_000_000
      ) {
        return res.status(413).json({
          error:
            'Arquivo maior que 2 MB',
        });
      }

      await q(
        `UPDATE files
        SET content=$1,
            updated_at=now()
        WHERE id=$2
          AND workspace_id=$3`,
        [
          content,
          f.id,
          req.params.id,
        ]
      );

      await q(
        `UPDATE workspaces
        SET updated_at=now()
        WHERE id=$1`,
        [req.params.id]
      );

      notifyTree(req.params.id);

      res.json({
        ok: true,
      });
    })
  );

  // Renomear / mover arquivo
  // ou pasta inteira.
  r.patch(
    '/:id/files/:fileId',
    need('editor'),
    a(async (req, res) => {
      const p = z
        .object({
          path: pathSchema,
        })
        .safeParse(req.body);

      if (!p.success) {
        return res.status(400).json({
          error:
            p.error.issues[0]
              ?.message ||
            'Caminho inválido',
        });
      }

      const f = await fileOf(
        req.params.id,
        req.params.fileId
      );

      if (!f) {
        return res.status(404).json({
          error:
            'Arquivo não encontrado',
        });
      }

      const to = p.data.path;

      if (
        f.is_folder &&
        (to + '/').startsWith(
          f.path + '/'
        )
      ) {
        return res.status(400).json({
          error:
            'Não dá para mover uma pasta para dentro dela mesma',
        });
      }

      try {
        const parts =
          to.split('/');

        for (
          let i = 1;
          i < parts.length;
          i++
        ) {
          await q(
            `INSERT INTO files(
              workspace_id,
              path,
              is_folder
            )
            VALUES ($1,$2,true)
            ON CONFLICT DO NOTHING`,
            [
              req.params.id,
              parts
                .slice(0, i)
                .join('/'),
            ]
          );
        }

        if (f.is_folder) {
          await q(
            `UPDATE files
            SET path =
              $1 ||
              substr(
                path,
                length($2)+1
              )
            WHERE workspace_id=$3
              AND (
                path=$2
                OR left(
                  path,
                  length($2)+1
                ) =
                $2 || '/'
              )`,
            [
              to,
              f.path,
              req.params.id,
            ]
          );
        } else {
          await q(
            `UPDATE files
            SET path=$1
            WHERE id=$2`,
            [to, f.id]
          );
        }

        notifyTree(
          req.params.id
        );

        res.json({
          ok: true,
        });
      } catch (e) {
        if (!conflict(e, res)) {
          throw e;
        }
      }
    })
  );

  r.delete(
    '/:id/files/:fileId',
    need('editor'),
    a(async (req, res) => {
      const f = await fileOf(
        req.params.id,
        req.params.fileId
      );

      if (!f) {
        return res.status(404).json({
          error:
            'Arquivo não encontrado',
        });
      }

      const { rows } = await q(
        `DELETE FROM files
        WHERE workspace_id=$1
          AND (
            id=$2
            OR left(
              path,
              length($3)+1
            ) =
            $3 || '/'
          )
        RETURNING id`,
        [
          req.params.id,
          f.id,
          f.path,
        ]
      );

      rows.forEach((x) =>
        drop(x.id)
      );

      notifyTree(
        req.params.id
      );

      res.json({
        ok: true,
      });
    })
  );

  // ---------------------------------------------------------
  // HISTÓRICO DE VERSÕES
  // ---------------------------------------------------------

  r.get(
    '/:id/files/:fileId/versions',
    need('viewer'),
    a(async (req, res) => {
      if (
        !(await fileOf(
          req.params.id,
          req.params.fileId
        ))
      ) {
        return res.status(404).json({
          error:
            'Arquivo não encontrado',
        });
      }

      const { rows } = await q(
        `SELECT
          v.id,
          v.version_number,
          v.created_at,
          u.name AS author,
          length(v.content) AS size
        FROM file_versions v
        LEFT JOIN users u
          ON u.id=v.created_by
        WHERE v.file_id=$1
        ORDER BY
          v.version_number DESC
        LIMIT 100`,
        [req.params.fileId]
      );

      res.json(rows);
    })
  );

  r.post(
    '/:id/files/:fileId/versions',
    need('editor'),
    a(async (req, res) => {
      if (
        !(await fileOf(
          req.params.id,
          req.params.fileId
        ))
      ) {
        return res.status(404).json({
          error:
            'Arquivo não encontrado',
        });
      }

      await addVersion(
        req.params.fileId,
        await currentContent(
          req.params.fileId
        ),
        req.user.id
      );

      res.json({
        ok: true,
      });
    })
  );

  r.post(
    '/:id/files/:fileId/versions/:vid/restore',
    need('editor'),
    a(async (req, res) => {
      const { rows } = await q(
        `SELECT v.content
        FROM file_versions v
        JOIN files f
          ON f.id=v.file_id
        WHERE v.id=$1
          AND f.id=$2
          AND f.workspace_id=$3`,
        [
          Number(req.params.vid) ||
            0,
          isUuid(
            req.params.fileId
          )
            ? req.params.fileId
            : null,
          req.params.id,
        ]
      );

      if (!rows[0]) {
        return res.status(404).json({
          error:
            'Versão não encontrada',
        });
      }

      // Backup antes de restaurar.
      await addVersion(
        req.params.fileId,
        await currentContent(
          req.params.fileId
        ),
        req.user.id
      );

      await restoreContent(
        req.params.fileId,
        rows[0].content,
        req.user.id
      );

      res.json({
        ok: true,
      });
    })
  );

  return r;
}