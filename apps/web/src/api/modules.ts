import { modulesRoutes, type ModuleEntry } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

export const modulesQueryKey = ["modules"] as const;

type ModulesAnswer = Awaited<ReturnType<typeof listModules>>;

function listModules() {
  return callRoute(modulesRoutes.listModules);
}

/** Every module, with whether it is on and the member's permission on it. */
export function useModules() {
  return useQuery({ queryKey: modulesQueryKey, queryFn: listModules });
}

export interface ModuleSwitch {
  readonly key: string;
  readonly on: boolean;
}

/**
 * Switches a module on or off for the whole instance. Admins only, with a recent sign-in. The
 * modules are refetched too, as switching one off switches off those that require it (0016).
 */
export function useSwitchModule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, on }: ModuleSwitch) =>
      callRoute(modulesRoutes.switchModule, { params: { key }, body: { on } }),
    onSuccess: (switched: ModuleEntry) => {
      queryClient.setQueryData<ModulesAnswer>(modulesQueryKey, (answer) =>
        answer === undefined
          ? answer
          : {
              modules: answer.modules.map((module) =>
                module.key === switched.key ? switched : module,
              ),
            },
      );
      return queryClient.invalidateQueries({ queryKey: modulesQueryKey });
    },
  });
}
