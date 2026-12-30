from uuid import uuid4

from .repository import load


async def list_owned(conn, owner_id):
    return await (await conn.execute(
        """SELECT c.id,c.name,count(b.id) AS board_count
           FROM clients c LEFT JOIN briefs b ON b.client_id=c.id
           WHERE c.owner_id=%s GROUP BY c.id ORDER BY lower(c.name),c.id""",
        (owner_id,),
    )).fetchall()


async def create(conn, owner_id, name):
    return await (await conn.execute(
        """INSERT INTO clients (id,owner_id,name) VALUES (%s,%s,%s)
           ON CONFLICT DO NOTHING RETURNING id,name""",
        (uuid4(), owner_id, name),
    )).fetchone()


async def owned(conn, client_id, owner_id):
    return await (await conn.execute(
        "SELECT id,name,share_key FROM clients WHERE id=%s AND owner_id=%s",
        (client_id, owner_id),
    )).fetchone()


async def history(conn, client_id):
    return await (await conn.execute(
        """SELECT b.id,b.product,b.audience,b.rules,b.mode,b.created_at,
                  (SELECT count(*) FROM headlines h WHERE h.brief_id=b.id AND h.starred) AS saved_count
           FROM briefs b WHERE b.client_id=%s ORDER BY b.created_at DESC,b.id DESC""",
        (client_id,),
    )).fetchall()


async def update_share(conn, client_id, owner_id, enabled):
    return await (await conn.execute(
        "UPDATE clients SET share_key=%s WHERE id=%s AND owner_id=%s RETURNING share_key",
        (uuid4() if enabled else None, client_id, owner_id),
    )).fetchone()


async def shared(conn, key, board_id):
    client = await (await conn.execute(
        "SELECT id,name,owner_id FROM clients WHERE share_key=%s", (key,),
    )).fetchone()
    if client is None:
        return None
    board = None
    if board_id:
        board = await load(conn, board_id, client["owner_id"], client_id=client["id"], include_feedback=False)
        if board is None:
            return None
    return {"name": client["name"], "boards": await history(conn, client["id"]), "board": board}


async def feedback_context(conn, client_id):
    return await (await conn.execute(
        """SELECT h.text, COALESCE(f.verdict, 'starred') AS verdict, COALESCE(f.note, '') AS note
           FROM briefs b JOIN headlines h ON h.brief_id=b.id
           LEFT JOIN headline_feedback f ON f.brief_id=h.brief_id AND f.headline_id=h.id
           WHERE b.client_id=%s AND (f.verdict IS NOT NULL OR h.starred)
           ORDER BY (f.verdict IS NOT NULL) DESC, COALESCE(f.updated_at,b.created_at) DESC, h.id
           LIMIT 8""",
        (client_id,),
    )).fetchall()


async def save_feedback(conn, owner_id, board_id, headline_id, verdict, note):
    return await (await conn.execute(
        """INSERT INTO headline_feedback (brief_id,headline_id,verdict,note)
           SELECT h.brief_id,h.id,%s,%s FROM headlines h JOIN briefs b ON b.id=h.brief_id
           WHERE b.id=%s AND h.id=%s AND b.owner_id=%s AND b.client_id IS NOT NULL
           ON CONFLICT (brief_id,headline_id) DO UPDATE
           SET verdict=excluded.verdict,note=excluded.note,updated_at=now()
           RETURNING verdict,note""",
        (verdict, note, board_id, headline_id, owner_id),
    )).fetchone()
