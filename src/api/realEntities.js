export function rejectSimulation(value) {
  if (!value || typeof value !== 'object') return;
  if (value.data_origin && value.data_origin !== 'real' || value.is_simulated || value.is_simulation) throw new Error('Simulation data cannot be written to real tables');
  Object.values(value).forEach(rejectSimulation);
}
export function createRealEntities(client, tables) {
  const unwrap = async query => { const { data, error } = await query; if (error) throw error; return data; };
  return Object.fromEntries(Object.entries(tables).map(([name, table]) => {
    const filter = (criteria = {}, sort = 'created_date', limit = 100, search) => {
      let query = client.from(table).select('*');
      for (const [key, value] of Object.entries(criteria)) {
        if (Array.isArray(value)) {
          if (!value.length) return Promise.resolve([]);
          query = query.in(key, value);
        } else {
          query = value === null ? query.is(key, null) : query.eq(key, value);
        }
      }
      if (search) query = query.ilike(search.column, search.pattern);
      query = query.order(sort.replace(/^-/, ''), { ascending: !sort.startsWith('-') });
      if (limit !== null) return unwrap(query.limit(limit));
      return (async () => {
        const rows = [];
        const pageSize = 500;
        query = query.order('id');
        for (let offset = 0; ; offset += pageSize) {
          const page = await unwrap(query.range(offset, offset + pageSize - 1));
          rows.push(...page);
          if (page.length < pageSize) return rows;
        }
      })();
    };
    return [name, {
      list: (sort, limit) => filter({}, sort, limit), filter,
      async searchNames(text, criteria = {}, limit = 200) {
        const pattern = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
        const matches = await Promise.all(['name', 'nickname'].map(column =>
          filter(criteria, 'name', limit, { column, pattern })));
        return [...new Map(matches.flat().map(row => [row.id, row])).values()]
          .sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
      },
      async byIds(ids) {
        const requests = [];
        for (let offset = 0; offset < ids.length; offset += 100) {
          requests.push(unwrap(client.from(table).select('*').in('id', ids.slice(offset, offset + 100))));
        }
        return (await Promise.all(requests)).flat();
      },
      create(input) { rejectSimulation(input); return unwrap(client.from(table).insert(input).select().single()); },
      update(id, input) { rejectSimulation(input); return unwrap(client.from(table).update(input).eq('id', id).select().single()); },
    }];
  }));
}
