# Basic Usage

Always prioritize using a supported framework over using the generated SDK
directly. Supported frameworks simplify the developer experience and help ensure
best practices are followed.




### React
For each operation, there is a wrapper hook that can be used to call the operation.

Here are all of the hooks that get generated:
```ts
import { useUpsertProfesional, useCreateEspacio, useUpdateEspacioIdentidad, useUpdateEspacioCobros, useUpdateEspacioRedes, useUpdateEspacio, useUpdateEspacioDirecciones, useUpdateEspacioTyC, useUpdateEspacioSlug, useCreateWorkshop } from '@antologico/dataconnect/react';
// The types of these hooks are available in react/index.d.ts

const { data, isPending, isSuccess, isError, error } = useUpsertProfesional(upsertProfesionalVars);

const { data, isPending, isSuccess, isError, error } = useCreateEspacio(createEspacioVars);

const { data, isPending, isSuccess, isError, error } = useUpdateEspacioIdentidad(updateEspacioIdentidadVars);

const { data, isPending, isSuccess, isError, error } = useUpdateEspacioCobros(updateEspacioCobrosVars);

const { data, isPending, isSuccess, isError, error } = useUpdateEspacioRedes(updateEspacioRedesVars);

const { data, isPending, isSuccess, isError, error } = useUpdateEspacio(updateEspacioVars);

const { data, isPending, isSuccess, isError, error } = useUpdateEspacioDirecciones(updateEspacioDireccionesVars);

const { data, isPending, isSuccess, isError, error } = useUpdateEspacioTyC(updateEspacioTyCVars);

const { data, isPending, isSuccess, isError, error } = useUpdateEspacioSlug(updateEspacioSlugVars);

const { data, isPending, isSuccess, isError, error } = useCreateWorkshop(createWorkshopVars);

```

Here's an example from a different generated SDK:

```ts
import { useListAllMovies } from '@dataconnect/generated/react';

function MyComponent() {
  const { isLoading, data, error } = useListAllMovies();
  if(isLoading) {
    return <div>Loading...</div>
  }
  if(error) {
    return <div> An Error Occurred: {error} </div>
  }
}

// App.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MyComponent from './my-component';

function App() {
  const queryClient = new QueryClient();
  return <QueryClientProvider client={queryClient}>
    <MyComponent />
  </QueryClientProvider>
}
```



## Advanced Usage
If a user is not using a supported framework, they can use the generated SDK directly.

Here's an example of how to use it with the first 5 operations:

```js
import { upsertProfesional, createEspacio, updateEspacioIdentidad, updateEspacioCobros, updateEspacioRedes, updateEspacio, updateEspacioDirecciones, updateEspacioTyC, updateEspacioSlug, createWorkshop } from '@antologico/dataconnect';


// Operation UpsertProfesional:  For variables, look at type UpsertProfesionalVars in ../index.d.ts
const { data } = await UpsertProfesional(dataConnect, upsertProfesionalVars);

// Operation CreateEspacio:  For variables, look at type CreateEspacioVars in ../index.d.ts
const { data } = await CreateEspacio(dataConnect, createEspacioVars);

// Operation UpdateEspacioIdentidad:  For variables, look at type UpdateEspacioIdentidadVars in ../index.d.ts
const { data } = await UpdateEspacioIdentidad(dataConnect, updateEspacioIdentidadVars);

// Operation UpdateEspacioCobros:  For variables, look at type UpdateEspacioCobrosVars in ../index.d.ts
const { data } = await UpdateEspacioCobros(dataConnect, updateEspacioCobrosVars);

// Operation UpdateEspacioRedes:  For variables, look at type UpdateEspacioRedesVars in ../index.d.ts
const { data } = await UpdateEspacioRedes(dataConnect, updateEspacioRedesVars);

// Operation UpdateEspacio:  For variables, look at type UpdateEspacioVars in ../index.d.ts
const { data } = await UpdateEspacio(dataConnect, updateEspacioVars);

// Operation UpdateEspacioDirecciones:  For variables, look at type UpdateEspacioDireccionesVars in ../index.d.ts
const { data } = await UpdateEspacioDirecciones(dataConnect, updateEspacioDireccionesVars);

// Operation UpdateEspacioTyC:  For variables, look at type UpdateEspacioTyCVars in ../index.d.ts
const { data } = await UpdateEspacioTyC(dataConnect, updateEspacioTyCVars);

// Operation UpdateEspacioSlug:  For variables, look at type UpdateEspacioSlugVars in ../index.d.ts
const { data } = await UpdateEspacioSlug(dataConnect, updateEspacioSlugVars);

// Operation CreateWorkshop:  For variables, look at type CreateWorkshopVars in ../index.d.ts
const { data } = await CreateWorkshop(dataConnect, createWorkshopVars);


```